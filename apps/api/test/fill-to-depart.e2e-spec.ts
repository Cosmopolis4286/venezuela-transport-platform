import { randomInt, randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import {
  todayInVenezuela,
  type AuthResponse,
  type OrganizationMembershipSummary,
  type OtpChallengeResponse,
  type Departure,
  type Route,
  type Stop,
} from '@vtp/shared-types';
import { eq } from 'drizzle-orm';
import request from 'supertest';
import { DatabaseService } from '../src/database/database.service.js';
import { bookings } from '../src/modules/bookings/bookings.schema.js';
import { notifications } from '../src/modules/notifications/notifications.schema.js';
import { NotificationsService } from '../src/modules/notifications/notifications.service.js';
import { users } from '../src/modules/identity/identity.schema.js';
import type { OtpMessage, OtpSender } from '../src/modules/identity/otp/otp-sender.js';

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

describe.runIf(expectDatabase)('Fill to depart (e2e)', () => {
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

  const signIn = async (email = `waitlist-e2e-${randomUUID()}@example.com`) => {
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

  it('sells a departure that leaves when it fills up', { timeout: 40_000 }, async () => {
    const db = app.get(DatabaseService).db;
    const reviewer = await signIn();
    await db.update(users).set({ platformRole: 'reviewer' }).where(eq(users.id, reviewer.user.id));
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
          legalName: `Espera ${run}`,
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
          seats: 6,
          ...extra,
        });
    await schedule({ minPassengers: 1 }).expect(400);
    await schedule({ minPassengers: 7 }).expect(400);
    await schedule({ minPassengers: 3, headwayMinutes: 30, lastDepartureTime: '10:00' }).expect(
      400,
    );
    const created = (await schedule({ minPassengers: 3 }).expect(201)).body as Route;
    expect(created.schedules[0]?.minPassengers).toBe(3);
    const scheduleUrl = `${org}/routes/${route.id}/schedules/${created.schedules[0]!.id}`;
    const patch = (minPassengers: number | null) =>
      http().patch(scheduleUrl).set('Authorization', owner.auth).send({ minPassengers });
    await patch(9).expect(400);
    expect(((await patch(4).expect(200)).body as Route).schedules[0]?.minPassengers).toBe(4);
    expect(((await patch(null).expect(200)).body as Route).schedules[0]?.minPassengers).toBeNull();
    await patch(3).expect(200);
    await http()
      .post(`${org}/routes/${route.id}/status`)
      .set('Authorization', owner.auth)
      .send({ status: 'active' })
      .expect(200);

    const tomorrow = new Date(Date.now() + 86_400_000 + 4 * 3_600_000).toISOString().slice(0, 10);
    const found = (
      await http()
        .get(`/api/v1/search/departures?from=${triunfo.id}&to=${tucupita.id}&date=${tomorrow}`)
        .expect(200)
    ).body as Departure[];
    const mine = found.find((d) => d.route.id === route.id);
    expect(mine?.fillToDepart).toEqual({ minPassengers: 3, booked: 0, missing: 3 });

    const { TripRemindersService } =
      await import('../src/modules/notifications/trip-reminders.service.js');
    const sweep = () => app.get(TripRemindersService).sweepFilled();
    // Nobody has paid: no departure is filled yet.
    expect(await sweep()).toBe(0);

    const book = (auth: string, seatNumber: string, n: number) =>
      http()
        .post('/api/v1/bookings')
        .set('Authorization', auth)
        .send({
          scheduleId: mine!.scheduleId,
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
        })
        .expect(201);
    const rider = await signIn();
    await http()
      .post('/api/v1/me/push-devices')
      .set('Authorization', rider.auth)
      .send({
        token: `ExponentPushToken[llena${run}]`,
        app: 'passenger',
        platform: 'android',
        locale: 'es',
      })
      .expect(204);
    const pay = async (id: string) =>
      db.update(bookings).set({ status: 'confirmed' }).where(eq(bookings.id, id));
    await pay(((await book(rider.auth, '1', 12_000_001)).body as { id: string }).id);
    await pay(((await book(rider.auth, '2', 12_000_002)).body as { id: string }).id);
    // 2 of 3: still waiting.
    expect(await sweep()).toBe(0);
    const again = (
      await http()
        .get(`/api/v1/search/departures?from=${triunfo.id}&to=${tucupita.id}&date=${tomorrow}`)
        .expect(200)
    ).body as Departure[];
    expect(again.find((d) => d.route.id === route.id)?.fillToDepart).toMatchObject({
      booked: 2,
      missing: 1,
    });

    const other = await signIn();
    await pay(((await book(other.auth, '3', 12_000_003)).body as { id: string }).id);
    expect(await sweep()).toBe(1);
    // Told once.
    expect(await sweep()).toBe(0);
    await app.get(NotificationsService).settled();
    expect(
      (
        await db
          .select({ kind: notifications.kind })
          .from(notifications)
          .where(eq(notifications.userId, rider.user.id))
      ).map((n) => n.kind),
    ).toContain('trip_filled');
  });
});
