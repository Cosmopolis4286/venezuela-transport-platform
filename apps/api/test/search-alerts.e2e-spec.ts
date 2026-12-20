import { randomInt, randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import {
  todayInVenezuela,
  type SearchAlert,
  type AuthResponse,
  type OrganizationMembershipSummary,
  type OtpChallengeResponse,
  type Route,
  type Stop,
} from '@vtp/shared-types';
import { eq } from 'drizzle-orm';
import request from 'supertest';
import { DatabaseService } from '../src/database/database.service.js';
import { addDays, dayOfWeek } from '../src/modules/network/departures.js';
import { NotificationsService } from '../src/modules/notifications/notifications.service.js';
import { SearchAlertsService } from '../src/modules/waitlist/search-alerts.service.js';
import { notifications } from '../src/modules/notifications/notifications.schema.js';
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

describe.runIf(expectDatabase)('Search alerts (e2e)', () => {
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

  const signIn = async (email = `alerts-e2e-${randomUUID()}@example.com`) => {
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
    'follows an empty search and is told once when a departure appears that day',
    { timeout: 40_000 },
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
            legalName: `Aviso ${run}`,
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
      // Only one weekday has service at first: the day after tomorrow's weekday, and the next
      // day has none.
      const served = addDays(todayInVenezuela(), 2);
      const empty = addDays(todayInVenezuela(), 3);
      const schedule = (day: number) =>
        http()
          .post(`${org}/routes/${route.id}/schedules`)
          .set('Authorization', owner.auth)
          .send({
            departureTime: '06:00',
            daysOfWeek: [day],
            validFrom: todayInVenezuela(),
            serviceClass: 'standard',
            seats: 40,
          });
      await schedule(dayOfWeek(served)).expect(201);
      await http()
        .post(`${org}/routes/${route.id}/status`)
        .set('Authorization', owner.auth)
        .send({ status: 'active' })
        .expect(200);

      const passenger = await signIn();
      await http()
        .post('/api/v1/me/push-devices')
        .set('Authorization', passenger.auth)
        .send({
          token: `ExponentPushToken[aviso${run}]`,
          app: 'passenger',
          platform: 'android',
          locale: 'es',
        })
        .expect(204);
      const alerts = () =>
        http().get('/api/v1/me/search-alerts').set('Authorization', passenger.auth);
      const follow = (date: string) =>
        http()
          .post('/api/v1/me/search-alerts')
          .set('Authorization', passenger.auth)
          .send({ fromStopId: triunfo.id, toStopId: tucupita.id, date });
      await http().get('/api/v1/me/search-alerts').expect(401);

      // A day with departures has nothing to wait for; a past day or the same stop is invalid.
      expect((await follow(served).expect(409)).body.error.reason).toBe('DEPARTURES_EXIST');
      await follow(addDays(todayInVenezuela(), -1)).expect(400);
      await http()
        .post('/api/v1/me/search-alerts')
        .set('Authorization', passenger.auth)
        .send({ fromStopId: triunfo.id, toStopId: triunfo.id, date: empty })
        .expect(400);

      const waiting = (await follow(empty).expect(201)).body as SearchAlert[];
      expect(waiting).toHaveLength(1);
      expect(waiting[0]).toMatchObject({
        from: { id: triunfo.id },
        to: { id: tucupita.id },
        date: empty,
      });
      // Asking twice is the same alert, and nothing is sent while there are still no departures.
      expect(((await follow(empty).expect(201)).body as SearchAlert[]).length).toBe(1);
      const sweeper = app.get(SearchAlertsService);
      await sweeper.sweep();
      expect(((await alerts().expect(200)).body as SearchAlert[]).length).toBe(1);

      // Another person's alert is not visible, nor removable by someone else.
      const other = await signIn();
      expect(
        (await http().get('/api/v1/me/search-alerts').set('Authorization', other.auth).expect(200))
          .body,
      ).toEqual([]);
      await http()
        .delete(`/api/v1/me/search-alerts/${waiting[0]!.id}`)
        .set('Authorization', other.auth)
        .expect(200);
      expect(((await alerts().expect(200)).body as SearchAlert[]).length).toBe(1);

      // The company adds service that day: the next sweep tells the passenger, once.
      await schedule(dayOfWeek(empty)).expect(201);
      expect(await sweeper.sweep()).toBeGreaterThanOrEqual(1);
      await app.get(NotificationsService).settled();
      const kinds = async () =>
        (
          await db
            .select({ kind: notifications.kind })
            .from(notifications)
            .where(eq(notifications.userId, passenger.user.id))
        ).map((n) => n.kind);
      expect(await kinds()).toContain('departure_available');
      expect((await alerts().expect(200)).body).toEqual([]);
      await sweeper.sweep();
      await app.get(NotificationsService).settled();
      expect((await kinds()).filter((k) => k === 'departure_available')).toHaveLength(1);
    },
  );
});
