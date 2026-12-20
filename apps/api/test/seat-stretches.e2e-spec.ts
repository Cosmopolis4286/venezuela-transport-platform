import { randomInt, randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import {
  presetLayout,
  type AuthResponse,
  type OrganizationMembershipSummary,
  type OtpChallengeResponse,
  type Route,
  type SeatLayout,
  type Stop,
  type TripAvailability,
} from '@vtp/shared-types';
import { eq } from 'drizzle-orm';
import request from 'supertest';
import { DatabaseService } from '../src/database/database.service.js';
import { users } from '../src/modules/identity/identity.schema.js';
import type { OtpMessage, OtpSender } from '../src/modules/identity/otp/otp-sender.js';
import { addDays, todayInVenezuela } from '../src/modules/network/departures.js';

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

describe.runIf(expectDatabase)('Seat stretches (e2e)', () => {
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

  const signIn = async (email = `book-e2e-${randomUUID()}@example.com`) => {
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

  const passenger = (seatNumber: string, n = randomInt(10_000_000, 30_000_000)) => ({
    seatNumber,
    firstName: 'Ana',
    lastName: `Viajera ${run}`,
    documentType: 'V',
    documentNumber: `${n}`,
  });

  it(
    'resells a seat on the stretch a passenger does not ride (ADR-163)',
    { timeout: 30_000 },
    async () => {
      const reviewer = await signIn();
      const db = app.get(DatabaseService).db;
      await db
        .update(users)
        .set({ platformRole: 'reviewer' })
        .where(eq(users.id, reviewer.user.id));
      const stop = async (name: string) =>
        (
          await http()
            .post('/api/v1/admin/stops')
            .set('Authorization', reviewer.auth)
            .send({ kind: 'terminal', name: `${name} ${run}`, city: name, state: 'Estado' })
            .expect(201)
        ).body as Stop;
      const [a, b, c] = [await stop('Alfa'), await stop('Beta'), await stop('Gamma')];
      const owner = await signIn();
      const { organization } = (
        await http()
          .post('/api/v1/organizations')
          .set('Authorization', owner.auth)
          .send({
            type: 'bus_company',
            legalName: `Tramos ${run}`,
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
      const layout = (
        await http()
          .post(`${org}/seat-layouts`)
          .set('Authorization', owner.auth)
          .send(presetLayout('sleeper_2_1'))
          .expect(201)
      ).body as SeatLayout;
      const route = (
        await http()
          .post(`${org}/routes`)
          .set('Authorization', owner.auth)
          .send({
            name: 'Alfa – Gamma',
            stops: [
              { stopId: a.id, minutesFromOrigin: 0 },
              { stopId: b.id, minutesFromOrigin: 120 },
              { stopId: c.id, minutesFromOrigin: 240 },
            ],
          })
          .expect(201)
      ).body as Route;
      const routeUrl = `${org}/routes/${route.id}`;
      await http()
        .put(`${routeUrl}/fares`)
        .set('Authorization', owner.auth)
        .send({
          fares: [
            { fromStopId: a.id, toStopId: b.id, amount: '8', currency: 'USD' },
            { fromStopId: b.id, toStopId: c.id, amount: '8', currency: 'USD' },
            { fromStopId: a.id, toStopId: c.id, amount: '15', currency: 'USD' },
          ],
        })
        .expect(200);
      const today = todayInVenezuela();
      const scheduleId = (
        (
          await http()
            .post(`${routeUrl}/schedules`)
            .set('Authorization', owner.auth)
            .send({
              departureTime: '23:00',
              daysOfWeek: [0, 1, 2, 3, 4, 5, 6],
              validFrom: today,
              serviceClass: 'sleeper',
              seatLayoutId: layout.id,
            })
            .expect(201)
        ).body as Route
      ).schedules[0]!.id;
      await http()
        .post(`${routeUrl}/status`)
        .set('Authorization', owner.auth)
        .send({ status: 'active' })
        .expect(200);
      const date = addDays(today, 2);
      const availability = async (from: Stop, to: Stop) =>
        (
          await http()
            .get('/api/v1/trips/availability')
            .query({ scheduleId, serviceDate: date, from: from.id, to: to.id })
            .expect(200)
        ).body as TripAvailability;
      const book = (auth: string, from: Stop, to: Stop, seat: string) =>
        http()
          .post('/api/v1/bookings')
          .set('Authorization', auth)
          .send({
            scheduleId,
            serviceDate: date,
            fromStopId: from.id,
            toStopId: to.id,
            passengers: [passenger(seat)],
          });

      const [ana, luis, eva, ivan] = [
        await signIn(),
        await signIn(),
        await signIn(),
        await signIn(),
      ];
      // Ana rides Alfa → Beta in seat 1.
      await book(ana.auth, a, b, '1').expect(201);
      // That seat is free for Beta → Gamma but not for the stretches that include Alfa → Beta.
      expect((await availability(b, c)).takenSeats).toEqual([]);
      expect((await availability(a, b)).takenSeats).toEqual(['1']);
      expect((await availability(a, c)).takenSeats).toEqual(['1']);
      // So Luis can take it from Beta to Gamma, but nobody can take it for the whole route.
      await book(eva.auth, a, c, '1').expect(409);
      await book(luis.auth, b, c, '1').expect(201);
      // Now it is taken on every stretch.
      expect((await availability(b, c)).takenSeats).toEqual(['1']);
      await book(ivan.auth, b, c, '1').expect(409);
      await book(ivan.auth, a, b, '1').expect(409);
      // Another seat is still free for the whole route.
      await book(eva.auth, a, c, '2').expect(201);
    },
  );
});
