import { randomInt, randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import {
  todayInVenezuela,
  type AuthResponse,
  type OrganizationMembershipSummary,
  type OtpChallengeResponse,
  type CatalogCompany,
  type CatalogHome,
  type CatalogRoute,
  type CatalogTerminal,
  type CatalogTerminalDetail,
  type CatalogRouteDetail,
  type WaitlistEntry,
  type WaitlistResumedEntry,
  type WaitlistSuggestion,
  type Route,
  type Stop,
} from '@vtp/shared-types';
import { eq } from 'drizzle-orm';
import request from 'supertest';
import { DatabaseService } from '../src/database/database.service.js';
import { NotificationsService } from '../src/modules/notifications/notifications.service.js';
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

describe.runIf(expectDatabase)('Waitlist and reliability (e2e)', () => {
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

  it(
    'waits for a stopped route, is told when it runs again, and shows the reliability',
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
      await http()
        .post(`${org}/routes/${route.id}/schedules`)
        .set('Authorization', owner.auth)
        .send({
          departureTime: '06:00',
          daysOfWeek: [0, 1, 2, 3, 4, 5, 6],
          validFrom: todayInVenezuela(),
          serviceClass: 'standard',
          seats: 40,
        })
        .expect(201);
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
          token: `ExponentPushToken[espera${run}]`,
          app: 'passenger',
          platform: 'android',
          locale: 'es',
        })
        .expect(204);
      const mine = () => http().get('/api/v1/me/waitlist').set('Authorization', passenger.auth);
      const join = () =>
        http()
          .post('/api/v1/me/waitlist')
          .set('Authorization', passenger.auth)
          .send({ routeId: route.id });
      const notice = (reason: string | null) =>
        http()
          .post(`${org}/dispatch/service-notice`)
          .set('Authorization', owner.auth)
          .send({ routeId: route.id, reason });

      // A running route cannot be waited for.
      await join().expect(409);
      await http().get('/api/v1/me/waitlist').expect(401);

      await notice('Sin gasolina hoy').expect(200);
      const suggestions = () =>
        http().get('/api/v1/me/waitlist/suggestions').set('Authorization', passenger.auth);
      // A stopped route is offered until the passenger waits for it.
      expect(
        ((await suggestions().expect(200)).body as WaitlistSuggestion[]).find(
          (s) => s.routeId === route.id,
        ),
      ).toMatchObject({
        routeName: 'El Triunfo – Tucupita',
        notice: { reason: 'Sin gasolina hoy' },
      });
      await http().get('/api/v1/me/waitlist/suggestions').expect(401);
      const waiting = (await join().expect(201)).body as WaitlistEntry[];
      expect(waiting).toHaveLength(1);
      expect(waiting[0]).toMatchObject({
        routeId: route.id,
        notice: { reason: 'Sin gasolina hoy' },
      });
      // Joining twice is the same entry.
      expect(((await join().expect(201)).body as WaitlistEntry[]).length).toBe(1);
      expect(
        ((await suggestions().expect(200)).body as WaitlistSuggestion[]).some(
          (s) => s.routeId === route.id,
        ),
      ).toBe(false);

      const detail = (await http().get(`/api/v1/catalog/routes/${route.id}`).expect(200))
        .body as CatalogRouteDetail;
      expect(detail.reliability).toMatchObject({ trips: 0, rate: null, level: null });
      // The public list carries what the Rutas page compares (ADR-259).
      const listed = (await http().get('/api/v1/catalog/routes').expect(200))
        .body as CatalogRoute[];
      expect(listed.find((r) => r.id === route.id)).toMatchObject({
        fare: { amount: '5.00', currency: 'USD' },
        durationMinutes: 90,
        scheduleCount: 1,
        reliability: { rate: null, level: null },
      });
      expect(detail.fare).toMatchObject({ amount: '5.00', currency: 'USD' });
      // The landing page's one small answer (ADR-274): this route is running and has a fare.
      const homeRes = await http().get('/api/v1/catalog/home').expect(200);
      expect(homeRes.headers['cache-control']).toContain('max-age=30');
      const home = homeRes.body as CatalogHome;
      expect(home.stats.routes).toBeGreaterThanOrEqual(1);
      expect(home.routes.length).toBeLessThanOrEqual(4);
      expect(home.chips.length).toBeLessThanOrEqual(6);
      const companies = (await http().get('/api/v1/catalog/companies').expect(200))
        .body as CatalogCompany[];
      expect(companies.find((c) => c.id === organization.id)?.reliability.level).toBeNull();
      // The terminal page (ADR-263): the route that stops there, with its fare and companies.
      const terminals = (await http().get('/api/v1/catalog/terminals').expect(200))
        .body as CatalogTerminal[];
      const here = terminals.find((item) => item.routes > 0 && item.companies > 0);
      expect(here).toBeDefined();
      const terminal = (await http().get(`/api/v1/catalog/terminals/${here!.id}`).expect(200))
        .body as CatalogTerminalDetail;
      expect(terminal.routeList.length).toBeGreaterThan(0);
      expect(terminal.sameCity.every((item) => item.city === terminal.city)).toBe(true);

      // What the Empresas page compares (ADR-260).
      expect(companies.find((c) => c.id === organization.id)).toMatchObject({
        logoUrl: null,
        rating: { average: null, count: 0 },
        cheapestFare: { amount: '5.00', currency: 'USD' },
        scheduleCount: 1,
        cities: expect.arrayContaining(['Tucupita']),
      });

      const own = (
        await http().get(`${org}/reports/reliability`).set('Authorization', owner.auth).expect(200)
      ).body as { overall: { trips: number }; routes: { routeId: string }[] };
      expect(own.overall.trips).toBe(0);
      expect(own.routes.map((r) => r.routeId)).toContain(route.id);
      await http()
        .get(`${org}/reports/reliability`)
        .set('Authorization', passenger.auth)
        .expect(404);

      const resumed = (await notice(null).expect(200)).body as { notified: number };
      expect(resumed.notified).toBe(1);
      await app.get(NotificationsService).settled();
      expect(
        (
          await app
            .get(DatabaseService)
            .db.select({ kind: notifications.kind })
            .from(notifications)
            .where(eq(notifications.userId, passenger.user.id))
        ).map((n) => n.kind),
      ).toContain('service_resumed');
      expect((await mine().expect(200)).body).toEqual([]);
      // The route moves to "ya volvieron" instead of disappearing.
      const resumedList = () =>
        http().get('/api/v1/me/waitlist/resumed').set('Authorization', passenger.auth);
      expect((await resumedList().expect(200)).body as WaitlistResumedEntry[]).toEqual([
        expect.objectContaining({ routeId: route.id, routeName: 'El Triunfo – Tucupita' }),
      ]);
      await http().get('/api/v1/me/waitlist/resumed').expect(401);

      // Leaving a list is idempotent, and it also clears the "ya volvieron" entry.
      await http()
        .delete(`/api/v1/me/waitlist/${route.id}`)
        .set('Authorization', passenger.auth)
        .expect(200);
      expect((await resumedList().expect(200)).body).toEqual([]);
    },
  );
});
