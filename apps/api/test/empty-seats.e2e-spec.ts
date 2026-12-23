import { randomInt, randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import {
  TICKET_QR_PREFIX,
  todayInVenezuela,
  type AuthResponse,
  type Booking,
  type OrganizationMembershipSummary,
  type OtpChallengeResponse,
  type Route,
  type Stop,
  type TripAvailability,
} from '@vtp/shared-types';
import { and, eq } from 'drizzle-orm';
import request from 'supertest';
import { DatabaseService } from '../src/database/database.service.js';
import { bookingPassengers, bookings } from '../src/modules/bookings/bookings.schema.js';
import { users } from '../src/modules/identity/identity.schema.js';
import type { OtpMessage, OtpSender } from '../src/modules/identity/otp/otp-sender.js';
import { organizations } from '../src/modules/organizations/organizations.schema.js';
import { platformSettings } from '../src/modules/settlements/settlements.schema.js';

const expectDatabase = process.env.E2E_EXPECT_DATABASE === 'true';

class CapturingOtpSender implements OtpSender {
  readonly sent: OtpMessage[] = [];
  async send(message: OtpMessage): Promise<void> {
    this.sent.push(message);
  }
  codeFor(destination: string): string {
    const message = this.sent.findLast((m) => m.destination === destination);
    if (!message) throw new Error(`No code sent to ${destination}`);
    return message.code;
  }
}

describe.runIf(expectDatabase)('Paid empty seats (e2e)', () => {
  let app: NestExpressApplication;
  const otp = new CapturingOtpSender();
  const http = () => request(app.getHttpServer());
  const run = randomUUID().slice(0, 8);

  beforeAll(async () => {
    process.env.AUTH_RATE_LIMIT_MAX = '1000';
    process.env.RATE_LIMIT_MAX = '10000';
    process.env.OTP_RESEND_SECONDS = '0';
    process.env.OTP_MAX_PER_HOUR = '100';
    const { AppModule } = await import('../src/app.module.js');
    const { configureApp } = await import('../src/app.setup.js');
    const { OTP_SENDER } = await import('../src/modules/identity/otp/otp-sender.js');
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(OTP_SENDER)
      .useValue(otp)
      .compile();
    app = moduleRef.createNestApplication<NestExpressApplication>();
    configureApp(app);
    await app.init();
  });

  afterAll(async () => {
    await app?.close();
  });

  const signIn = async (email = `empty-e2e-${randomUUID()}@example.com`) => {
    const challenge = (
      await http()
        .post('/api/v1/auth/otp/request')
        .send({ channel: 'email', destination: email })
        .expect(202)
    ).body as OtpChallengeResponse;
    const res = (
      await http()
        .post('/api/v1/auth/otp/verify')
        .send({ challengeId: challenge.challengeId, code: otp.codeFor(email), client: 'web' })
        .expect(200)
    ).body as AuthResponse;
    return { auth: `Bearer ${res.tokens.accessToken}`, user: res.user, email };
  };

  it(
    'sells the free seats with the seat, once, online, and gives them back on cancelling',
    { timeout: 60_000 },
    async () => {
      const db = app.get(DatabaseService).db;
      const reviewer = await signIn();
      await db
        .update(users)
        .set({ platformRole: 'reviewer' })
        .where(eq(users.id, reviewer.user.id));
      const stop = async (name: string) =>
        (
          await http()
            .post('/api/v1/admin/stops')
            .set('Authorization', reviewer.auth)
            .send({ kind: 'terminal', name: `${name} ${run}`, city: name, state: 'Delta Amacuro' })
            .expect(201)
        ).body as Stop;
      const [triunfo, tucupita] = [await stop('El Triunfo'), await stop('Tucupita')];
      const owner = await signIn();
      const { organization } = (
        await http()
          .post('/api/v1/organizations')
          .set('Authorization', owner.auth)
          .send({
            type: 'bus_company',
            legalName: `Vacios ${run}`,
            rif: `J-${randomInt(10_000_000, 99_999_999)}-${randomInt(0, 9)}`,
          })
          .expect(201)
      ).body as OrganizationMembershipSummary;
      await http()
        .post(`/api/v1/admin/organizations/${organization.id}/review`)
        .set('Authorization', reviewer.auth)
        .send({ decision: 'approve' })
        .expect(200);
      const org = `/api/v1/organizations/${organization.id}`;
      const route = (
        await http()
          .post(`${org}/routes`)
          .set('Authorization', owner.auth)
          .send({
            name: 'El Triunfo – Tucupita',
            stops: [
              { stopId: triunfo.id, minutesFromOrigin: 0 },
              { stopId: tucupita.id, minutesFromOrigin: 90 },
            ],
          })
          .expect(201)
      ).body as Route;
      await http()
        .put(`${org}/routes/${route.id}/fares`)
        .set('Authorization', owner.auth)
        .send({
          fares: [{ fromStopId: triunfo.id, toStopId: tucupita.id, amount: '5', currency: 'USD' }],
        })
        .expect(200);
      const schedule = (extra: object) =>
        http()
          .post(`${org}/routes/${route.id}/schedules`)
          .set('Authorization', owner.auth)
          .send({
            departureTime: '06:00',
            daysOfWeek: [0, 1, 2, 3, 4, 5, 6],
            validFrom: todayInVenezuela(),
            serviceClass: 'standard',
            seats: 4,
            ...extra,
          });
      // Only the platform's own line may offer it.
      await schedule({ allowEmptySeats: true }).expect(400);
      await db
        .update(organizations)
        .set({ operatedByPlatform: true })
        .where(eq(organizations.id, organization.id));
      // A bus is not "the car"; the price is 50 to 100 %.
      await schedule({ allowEmptySeats: true, seats: 12 }).expect(400);
      await schedule({ allowEmptySeats: true, emptySeatsPercent: 40 }).expect(400);
      await schedule({
        allowEmptySeats: true,
        headwayMinutes: 30,
        lastDepartureTime: '10:00',
      }).expect(400);
      const created = (await schedule({ allowEmptySeats: true }).expect(201)).body as Route;
      const scheduleId = created.schedules[0]!.id;
      expect(created.schedules[0]).toMatchObject({ allowEmptySeats: true, emptySeatsPercent: null });
      await http()
        .post(`${org}/routes/${route.id}/status`)
        .set('Authorization', owner.auth)
        .send({ status: 'active' })
        .expect(200);

      const tomorrow = new Date(Date.now() + 86_400_000 + 4 * 3_600_000)
        .toISOString()
        .slice(0, 10);
      const offer = async () =>
        (
          (
            await http()
              .get(
                `/api/v1/trips/availability?scheduleId=${scheduleId}&serviceDate=${tomorrow}&fromStopId=${triunfo.id}&toStopId=${tucupita.id}`,
              )
              .expect(200)
          ).body as TripAvailability
        ).emptySeatsOffer;
      // The default price is the whole fare, and can be managed.
      expect(await offer()).toEqual({ seats: 4, each: '5.00', fares: '20.00', percent: 100 });
      await db.update(platformSettings).set({ emptySeatsPercent: 80 });
      expect(await offer()).toEqual({ seats: 4, each: '4.00', fares: '16.00', percent: 80 });
      await db.update(platformSettings).set({ emptySeatsPercent: 100 });

      const rider = await signIn();
      const book = (auth: string, extra: object, seatNumber = '1', n = 13_000_001) =>
        http()
          .post('/api/v1/bookings')
          .set('Authorization', auth)
          .send({
            scheduleId,
            serviceDate: tomorrow,
            fromStopId: triunfo.id,
            toStopId: tucupita.id,
            passengers: [
              {
                seatNumber,
                firstName: 'Ana',
                lastName: `Viajera ${run}`,
                documentType: 'V',
                documentNumber: `${n}`,
              },
            ],
            ...extra,
          });
      // A stale price is refused instead of charged.
      await book(rider.auth, { buyEmptySeats: true, expectedEmptyFares: '9.00' }).expect(409);
      // Her seat is 5 and the 3 empty ones 5 each: 20 in fares.
      const held = (
        await book(rider.auth, { buyEmptySeats: true, expectedEmptyFares: '15.00' }).expect(201)
      ).body as Booking;
      expect(held).toMatchObject({ status: 'held', emptySeats: 3, fares: '20.00' });
      // One ticket only: the empty seats are not people.
      expect(held.passengers).toHaveLength(1);
      expect(await offer()).toBeNull();
      const rows = await db
        .select({ kind: bookingPassengers.kind, pin: bookingPassengers.pin })
        .from(bookingPassengers)
        .where(eq(bookingPassengers.bookingId, held.id));
      expect(rows.filter((r) => r.kind === 'empty')).toHaveLength(3);
      expect(rows.filter((r) => r.kind === 'empty').every((r) => r.pin === null)).toBe(true);
      const [row] = await db
        .select({ expiresAt: bookings.expiresAt })
        .from(bookings)
        .where(eq(bookings.id, held.id));
      expect(row!.expiresAt!.getTime() - Date.now()).toBeLessThanOrEqual(5 * 60_000);

      // The car is taken; another empty-seats hold is also refused, one unpaid at a time.
      const other = await signIn();
      await book(other.auth, {}, '2', 13_000_002).expect(409);
      await book(rider.auth, { buyEmptySeats: true }, '2').expect((res) => {
        expect(res.status).toBe(409);
        expect(res.body.error.reason).toBe('EMPTY_SEATS_HOLD_PENDING');
      });
      // Empty seats are paid online, never on boarding.
      await http()
        .post(`/api/v1/me/bookings/${held.id}/pay-on-boarding`)
        .set('Authorization', rider.auth)
        .expect((res) => {
          expect(res.status).toBe(409);
          expect(res.body.error.reason).toBe('EMPTY_SEATS_NEED_PAYMENT');
        });

      const payment = (
        await http()
          .post(`/api/v1/me/bookings/${held.id}/payments`)
          .set('Authorization', rider.auth)
          .send({ method: 'usdt' })
          .expect(201)
      ).body as { id: string };
      const paid = (
        await http()
          .post(`/api/v1/me/payments/${payment.id}/simulate`)
          .set('Authorization', rider.auth)
          .send({})
          .expect(200)
      ).body as Booking;
      expect(paid.status).toBe('confirmed');
      expect(paid.passengers).toHaveLength(1);
      // An empty seat has no ticket: its id does not validate.
      const [emptyRow] = await db
        .select({ id: bookingPassengers.id })
        .from(bookingPassengers)
        .where(and(eq(bookingPassengers.bookingId, held.id), eq(bookingPassengers.kind, 'empty')))
        .limit(1);
      await http()
        .post(`${org}/tickets/validate`)
        .set('Authorization', owner.auth)
        .send({ qr: `${TICKET_QR_PREFIX}${emptyRow!.id}` })
        .expect(404);

      // Cancelling gives the whole car back, and someone else may take it.
      await http()
        .post(`/api/v1/me/bookings/${held.id}/cancel`)
        .set('Authorization', rider.auth)
        .expect(200);
      expect(await offer()).toMatchObject({ seats: 4 });
      const next = await signIn();
      const again = (
        await book(next.auth, { buyEmptySeats: true }, '3', 13_000_004).expect(201)
      ).body as Booking;
      expect(again.emptySeats).toBe(3);
    },
  );
});
