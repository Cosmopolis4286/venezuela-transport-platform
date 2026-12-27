import { randomInt, randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import type {
  AuthResponse,
  DriverTaxiBoard,
  FleetVehicle,
  OnDemandFare,
  OperatorTaxiRide,
  RcvGap,
  OtpChallengeResponse,
  PendingRideFee,
  OperatingZone,
  Stop,
  StretchOption,
  TaxiRide,
} from '@vtp/shared-types';
import { onDemandFaresVersion } from '@vtp/shared-types';
import { and, eq } from 'drizzle-orm';
import request from 'supertest';
import { DatabaseService } from '../src/database/database.service.js';
import { users } from '../src/modules/identity/identity.schema.js';
import { settlementEntries } from '../src/modules/settlements/settlements.schema.js';
import { notifications } from '../src/modules/notifications/notifications.schema.js';
import { NotificationsService } from '../src/modules/notifications/notifications.service.js';
import { organizations } from '../src/modules/organizations/organizations.schema.js';
import {
  rideCancellationFees,
  taxiDriverReleases,
  taxiRides,
} from '../src/modules/taxi/taxi.schema.js';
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

/** A fare far from the official one is confirmed; zones decide on motorcycles (ADR-316). */
describe.runIf(expectDatabase)('Stretch fare and motorcycle guards (e2e)', () => {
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

  const signIn = async (role?: 'admin') => {
    const email = `ride-e2e-${randomUUID()}@example.com`;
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
    if (role) {
      await app
        .get(DatabaseService)
        .db.update(users)
        .set({ platformRole: role })
        .where(eq(users.id, res.user.id));
    }
    return { auth: `Bearer ${res.tokens.accessToken}`, user: res.user };
  };
  const reason = (res: request.Response) =>
    (res.body as { error: { reason?: string } }).error.reason;

  /** An active zone with these stops (ADR-028). */
  const zoneWith = async (auth: string, name: string, stopIds: string[]) => {
    const zone = (
      await http()
        .post('/api/v1/admin/zones')
        .set('Authorization', auth)
        .send({
          name: `${name} ${run}`,
          slug: `${name.toLowerCase().replace(/[^a-z]+/g, '-')}-${run}`,
          status: 'active',
        })
        .expect(201)
    ).body as OperatingZone;
    for (const stopId of stopIds) {
      await http()
        .patch(`/api/v1/admin/stops/${stopId}`)
        .set('Authorization', auth)
        .send({ zoneId: zone.id })
        .expect(200);
    }
    return zone;
  };

  it(
    'asks to confirm fares far from the official one and lets zones limit motorcycles',
    { timeout: 40_000 },
    async () => {
      const admin = await signIn('admin');
      const stop = async (name: string, latitude: number, longitude: number) =>
        (
          await http()
            .post('/api/v1/admin/stops')
            .set('Authorization', admin.auth)
            .send({
              kind: 'stop',
              name: `${name} ${run}`,
              city: `${name} ${run}`,
              state: 'Delta Amacuro',
              latitude,
              longitude,
            })
            .expect(201)
        ).body as Stop;
      // About 59 km apart in a straight line, like El Triunfo and Tucupita.
      const a = await stop('Guarda Triunfo', 8.58, -62.27);
      const b = await stop('Guarda Tucupita', 9.06, -62.05);
      const zone = await zoneWith(admin.auth, 'Guarda', [a.id, b.id]);

      const line = async (type: 'taxi_line' | 'moto_line') => {
        const owner = await signIn();
        const { organization } = (
          await http()
            .post('/api/v1/organizations')
            .set('Authorization', owner.auth)
            .send({
              type,
              legalName: `${type} ${run}`,
              rif: `J-${randomInt(10_000_000, 99_999_999)}-${randomInt(0, 9)}`,
            })
            .expect(201)
        ).body as { organization: { id: string } };
        await http()
          .post(`/api/v1/admin/organizations/${organization.id}/review`)
          .set('Authorization', admin.auth)
          .send({ decision: 'approve' })
          .expect(200);
        const url = `/api/v1/organizations/${organization.id}`;
        return (body: object) =>
          http().put(`${url}/taxi/stretch-fares`).set('Authorization', owner.auth).send(body);
      };
      const taxis = await line('taxi_line');
      const motos = await line('moto_line');
      const fare = (mode: string, amount: string) => ({
        fares: [{ stopIds: [a.id, b.id], mode, amount, currency: 'USD' }],
      });

      // --- Fare guard: the official fare is 10.00, so 1.00 (a missing zero) must be confirmed.
      await http()
        .put('/api/v1/admin/official-fares')
        .set('Authorization', admin.auth)
        .send({ stopIds: [a.id, b.id], mode: 'car', amount: '10.00', note: 'Prueba' })
        .expect(200);
      expect(reason(await taxis(fare('car', '1.00')).expect(409))).toBe('FARE_FAR_FROM_OFFICIAL');
      await taxis({ ...fare('car', '1.00'), confirmFarFromOfficial: true }).expect(200);
      // Within 50 % of the official fare saves without confirming.
      await taxis(fare('car', '12.00')).expect(200);

      // --- Motorcycles: the zone has no limit yet, then a limit shorter than the stretch.
      await motos(fare('motorcycle', '8.00')).expect(200);
      const zonePath = `/api/v1/admin/zones/${zone.id}`;
      const setZone = (body: object) =>
        http().patch(zonePath).set('Authorization', admin.auth).send(body);
      await setZone({ motorcycleMaxKm: 30 }).expect(200);
      expect(reason(await motos(fare('motorcycle', '8.00')).expect(409))).toBe(
        'MOTORCYCLE_STRETCH_TOO_LONG',
      );
      // The fare saved before is no longer offered to passengers; the car one still is.
      const options = (
        await http().get('/api/v1/taxi/stretch-options').query({ from: a.id, to: b.id }).expect(200)
      ).body as StretchOption[];
      expect(options.map((o) => o.mode)).toEqual(['car']);
      // A zone that switches motorcycles off refuses them whatever the distance.
      await setZone({ motorcycleMaxKm: null, motorcyclesAllowed: false }).expect(200);
      expect(reason(await motos(fare('motorcycle', '8.00')).expect(409))).toBe(
        'MOTORCYCLE_NOT_ALLOWED_HERE',
      );
      // And a limit above the stretch lets them back.
      await setZone({ motorcyclesAllowed: true, motorcycleMaxKm: 100 }).expect(200);
      await motos(fare('motorcycle', '8.00')).expect(200);
    },
  );
});
