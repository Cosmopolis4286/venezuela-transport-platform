import { randomInt, randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import type {
  AuthResponse,
  OperatingZone,
  OtpChallengeResponse,
  Stop,
  TripPlan,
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

/** The trip planner: a ride to a terminal and the bus from it, next to the buses alone (ADR-324). */
describe.runIf(expectDatabase)('Trip planner (e2e)', () => {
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
    const email = `plan-e2e-${randomUUID()}@example.com`;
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

  it('offers a ride to the terminal and the bus, with duration, price and the best of each', async () => {
    const admin = await signIn('admin');
    const stop = async (kind: string, name: string, latitude: number, longitude: number) =>
      (
        await http()
          .post('/api/v1/admin/stops')
          .set('Authorization', admin.auth)
          .send({
            kind,
            name: `${name} ${run}`,
            city: `${name} ${run}`,
            state: 'Bolívar',
            latitude,
            longitude,
          })
          .expect(201)
      ).body as Stop;
    // About 5.6 km from the barrio to the terminal; the bus goes on to Maturín.
    const barrio = await stop('stop', 'Barrio Planificador', 8.0, -62.6);
    const terminal = await stop('terminal', 'Terminal Planificador', 8.05, -62.6);
    const maturin = await stop('terminal', 'Maturín Planificador', 9.75, -63.18);
    // A barrio of Maturín, 5.6 km from its terminal: the last ride of the trip.
    const centro = await stop('stop', 'Centro Planificador', 9.7, -63.18);
    const zoneWith = async (name: string, stops: Stop[]) => {
      const zone = (
        await http()
          .post('/api/v1/admin/zones')
          .set('Authorization', admin.auth)
          .send({ name: `${name} ${run}`, slug: `${name.toLowerCase()}-${run}`, status: 'active' })
          .expect(201)
      ).body as OperatingZone;
      for (const s of stops) {
        await http()
          .patch(`/api/v1/admin/stops/${s.id}`)
          .set('Authorization', admin.auth)
          .send({ zoneId: zone.id })
          .expect(200);
      }
      return zone;
    };
    const zone = await zoneWith('Plan', [barrio, terminal]);
    await zoneWith('Maturin', [centro, maturin]);

    const line = async (type: 'taxi_line' | 'moto_line' | 'bus_company') => {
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
      return { url: `/api/v1/organizations/${organization.id}`, owner };
    };
    const taxis = await line('taxi_line');
    await http()
      .put(`${taxis.url}/taxi/terminals`)
      .set('Authorization', taxis.owner.auth)
      .send({ stopIds: [terminal.id, maturin.id] })
      .expect(200);
    const fare = (mode: string, amount: string) => ({
      fares: [{ stopIds: [barrio.id, terminal.id], mode, amount, currency: 'USD' }],
    });
    // The taxi line also rides the Maturín stretch.
    const taxiFares = {
      fares: [
        ...fare('car', '4.00').fares,
        { stopIds: [centro.id, maturin.id], mode: 'car', amount: '3.00', currency: 'USD' },
      ],
    };
    await http()
      .put(`${taxis.url}/taxi/stretch-fares`)
      .set('Authorization', taxis.owner.auth)
      .send(taxiFares)
      .expect(200);
    const motos = await line('moto_line');
    await http()
      .put(`${motos.url}/taxi/stretch-fares`)
      .set('Authorization', motos.owner.auth)
      .send(fare('motorcycle', '1.50'))
      .expect(200);

    // The bus from the terminal to Maturín, leaving at 08:00 tomorrow.
    const company = await line('bus_company');
    const route = (
      await http()
        .post(`${company.url}/routes`)
        .set('Authorization', company.owner.auth)
        .send({
          name: `Terminal – Maturín ${run}`,
          scope: 'interurban',
          mode: 'bus',
          stops: [
            { stopId: terminal.id, minutesFromOrigin: 0 },
            { stopId: maturin.id, minutesFromOrigin: 240 },
          ],
        })
        .expect(201)
    ).body as { id: string };
    const tomorrow = addDays(todayInVenezuela(), 1);
    await http()
      .put(`${company.url}/routes/${route.id}/fares`)
      .set('Authorization', company.owner.auth)
      .send({
        fares: [{ fromStopId: terminal.id, toStopId: maturin.id, amount: '8', currency: 'USD' }],
      })
      .expect(200);
    await http()
      .post(`${company.url}/routes/${route.id}/schedules`)
      .set('Authorization', company.owner.auth)
      .send({
        departureTime: '08:00',
        daysOfWeek: [0, 1, 2, 3, 4, 5, 6],
        validFrom: tomorrow,
        serviceClass: 'standard',
        seats: 30,
      })
      .expect(201);
    await http()
      .post(`${company.url}/routes/${route.id}/status`)
      .set('Authorization', company.owner.auth)
      .send({ status: 'active' })
      .expect(200);

    const plans = async (query: object) =>
      (await http().get('/api/v1/search/plans').query(query).expect(200)).body as TripPlan[];
    const search = { from: barrio.id, to: maturin.id, date: tomorrow };

    // From the barrio there is no bus: a taxi or a motorcycle taxi to the terminal, then the bus.
    const all = await plans(search);
    expect(all).toHaveLength(2);
    for (const plan of all) {
      expect(plan.legs.map((l) => l.kind)).toEqual(['ride', 'bus']);
      expect(plan).toMatchObject({
        changes: 1,
        tight: false,
        arrivesAt: `${tomorrow}T12:00:00-04:00`,
      });
    }
    const rideMode = (p: TripPlan) => {
      const leg = p.legs[0];
      return leg?.kind === 'ride' ? leg.mode : null;
    };
    const taxi = all.find((p) => rideMode(p) === 'car')!;
    const moto = all.find((p) => rideMode(p) === 'motorcycle')!;
    // The motorcycle is estimated at 10 minutes, the car at 15; both arrive 30 minutes early.
    expect(moto).toMatchObject({
      departsAt: `${tomorrow}T07:20:00-04:00`,
      totalMinutes: 280,
      price: { currency: 'USD', min: '9.50', max: '9.50' },
    });
    expect(taxi).toMatchObject({
      departsAt: `${tomorrow}T07:15:00-04:00`,
      totalMinutes: 285,
      price: { currency: 'USD', min: '12.00', max: '12.00' },
    });
    expect(moto.legs[0]).toMatchObject({
      zoneId: zone.id,
      minutes: 10,
      arrivesAt: `${tomorrow}T07:30:00-04:00`,
    });
    // The best of each kind is marked.
    expect(moto.badges).toEqual(['fastest', 'cheapest', 'fewest_changes']);
    expect(taxi.badges).toEqual([]);

    // Only what the passenger accepts.
    expect((await plans({ ...search, rides: 'car' })).map((p) => p.id)).toEqual([taxi.id]);
    expect((await plans({ ...search, rides: 'motorcycle' })).map((p) => p.id)).toEqual([moto.id]);
    expect(await plans({ ...search, rides: 'none' })).toEqual([]);

    // A ride on both ends: the bus between two terminals, a car from the Maturín terminal to the centro.
    const both = await plans({ from: barrio.id, to: centro.id, date: tomorrow });
    expect(both).toHaveLength(2);
    for (const plan of both) {
      expect(plan.legs.map((l) => l.kind)).toEqual(['ride', 'bus', 'ride']);
      expect(plan).toMatchObject({ changes: 2, arrivesAt: `${tomorrow}T12:25:00-04:00` });
      expect(plan.legs[2]).toMatchObject({
        mode: 'car',
        from: { id: maturin.id },
        to: { id: centro.id },
        leaveBy: `${tomorrow}T12:00:00-04:00`,
        minutes: 15,
      });
    }
    // The last ride alone: from the first terminal, where the bus leaves.
    const lastOnly = await plans({ from: terminal.id, to: centro.id, date: tomorrow });
    expect(lastOnly).toHaveLength(1);
    expect(lastOnly[0]).toMatchObject({
      changes: 1,
      departsAt: `${tomorrow}T08:00:00-04:00`,
      totalMinutes: 265,
      price: { currency: 'USD', min: '11.00', max: '11.00' },
    });
    expect(lastOnly[0]!.legs.map((l) => l.kind)).toEqual(['bus', 'ride']);

    // From the terminal itself: the bus alone, and nothing to compare it with.
    const direct = await plans({ from: terminal.id, to: maturin.id, date: tomorrow });
    expect(direct).toHaveLength(1);
    expect(direct[0]).toMatchObject({
      changes: 0,
      totalMinutes: 240,
      price: { currency: 'USD', min: '8.00', max: '8.00' },
      badges: [],
    });
    expect(direct[0]!.legs.map((l) => l.kind)).toEqual(['bus']);

    await http()
      .get('/api/v1/search/plans')
      .query({ ...search, to: barrio.id, rides: 'x' })
      .expect(400);
    await http()
      .get('/api/v1/search/plans')
      .query({ ...search, to: barrio.id, from: barrio.id })
      .expect(400);
  });
});
