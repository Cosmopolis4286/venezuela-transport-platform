import { randomInt, randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import type {
  AuthResponse,
  DriverTaxiBoard,
  FleetVehicle,
  OnDemandFare,
  DriverAnnouncements,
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
import { TaxiService } from '../src/modules/taxi/taxi.service.js';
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

/** Taxis and motorcycles on demand between two stops of a corridor (ADR-028). */
describe.runIf(expectDatabase)('On-demand stretch rides (e2e)', () => {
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
    'quotes stretch fares, offers rides to the lines that ride them and keeps drivers free',
    { timeout: 30_000 },
    async () => {
      const admin = await signIn('admin');
      const stop = async (name: string) =>
        (
          await http()
            .post('/api/v1/admin/stops')
            .set('Authorization', admin.auth)
            .send({
              kind: 'stop',
              name: `${name} ${run}`,
              city: `${name} ${run}`,
              state: 'Bolívar',
            })
            .expect(201)
        ).body as Stop;
      const a = await stop('Demanda San Félix');
      const b = await stop('Demanda Puerto Ordaz');
      const outside = await stop('Demanda Caracas');
      const area = await zoneWith(admin.auth, 'Demanda', [a.id, b.id]);
      // The app lists a zone's stops to choose the stretch from.
      expect(
        ((await http().get('/api/v1/stops').query({ zoneId: area.id }).expect(200)).body as Stop[])
          .map((s) => s.id)
          .sort(),
      ).toEqual([a.id, b.id].sort());

      // Three approved lines; their owners drive (owners have every permission).
      const line = async (type: 'taxi_line' | 'moto_line', plate: string) => {
        const owner = await signIn();
        const { organization } = (
          await http()
            .post('/api/v1/organizations')
            .set('Authorization', owner.auth)
            .send({
              type,
              legalName: `${type} ${run} ${plate}`,
              rif: `J-${randomInt(10_000_000, 99_999_999)}-${randomInt(0, 9)}`,
            })
            .expect(201)
        ).body as { organization: { id: string } };
        await http()
          .post(`/api/v1/admin/organizations/${organization.id}/review`)
          .set('Authorization', admin.auth)
          .send({ decision: 'approve' })
          .expect(200);
        // The owner also drives: online ("en línea") to see and take requests.
        await http()
          .put('/api/v1/me/taxi/availability')
          .set('Authorization', owner.auth)
          .send({ online: true })
          .expect(200);
        const url = `/api/v1/organizations/${organization.id}`;
        const vehicle = (
          await http()
            .post(`${url}/vehicles`)
            .set('Authorization', owner.auth)
            .send({ plate })
            .expect(201)
        ).body as FleetVehicle;
        // A vehicle takes rides only with an RCV policy on record.
        await http()
          .put(`${url}/vehicles/${vehicle.id}/documents/insurance`)
          .set('Authorization', owner.auth)
          .send({ number: 'RCV-1', expiresOn: '2035-01-01' })
          .expect(200);
        const fares = (body: object) =>
          http().put(`${url}/taxi/stretch-fares`).set('Authorization', owner.auth).send(body);
        return { id: organization.id, url, owner, vehicle, fares };
      };
      const motos = await line('moto_line', `MT${randomInt(100, 999)}AB`);
      const taxis = await line('taxi_line', `TX${randomInt(100, 999)}AB`);
      const cheaper = await line('taxi_line', `TY${randomInt(100, 999)}AB`);

      // --- Fixed fares per stretch, either way, in the line's own vehicle.
      const fare = (mode: string, amount: string, stops = [a.id, b.id]) => ({
        fares: [{ stopIds: stops, mode, amount, currency: 'USD' }],
      });
      expect(reason(await motos.fares(fare('car', '3.00')).expect(409))).toBe(
        'TRANSPORT_MODE_NOT_ALLOWED',
      );
      expect(
        reason(await motos.fares(fare('motorcycle', '2.00', [a.id, outside.id])).expect(409)),
      ).toBe('STOPS_OUTSIDE_ZONE');
      expect(
        ((await motos.fares(fare('motorcycle', '2')).expect(200)).body as OnDemandFare[])[0],
      ).toMatchObject({ mode: 'motorcycle', amount: '2.00', zoneId: area.id });
      await taxis.fares(fare('car', '5.00', [b.id, a.id])).expect(200);
      await cheaper.fares(fare('car', '4.00')).expect(200);

      // --- Two people editing the same fares: the second save is refused, not merged over.
      const versionOf = async (l: typeof cheaper) =>
        onDemandFaresVersion(
          (
            (
              await http()
                .get(`${l.url}/taxi/stretch-fares`)
                .set('Authorization', l.owner.auth)
                .expect(200)
            ).body as OnDemandFare[]
          ).map((f) => ({
            stopIds: [f.stops[0].id, f.stops[1].id] as [string, string],
            mode: f.mode,
            amount: f.amount,
            currency: f.currency,
          })),
        );
      const loaded = await versionOf(cheaper);
      await cheaper.fares({ ...fare('car', '4.50'), expectedVersion: loaded }).expect(200);
      expect(
        reason(
          await cheaper.fares({ ...fare('car', '9.00'), expectedVersion: loaded }).expect(409),
        ),
      ).toBe('FARES_CHANGED');
      expect(await versionOf(cheaper)).not.toBe(loaded);
      // Without a version nothing is checked (other clients); this restores the fare used below.
      await cheaper.fares(fare('car', '4.00')).expect(200);
      const options = (
        await http().get('/api/v1/taxi/stretch-options').query({ from: b.id, to: a.id }).expect(200)
      ).body as StretchOption[];
      expect(options).toEqual([
        { mode: 'car', lines: 2, currency: 'USD', minFare: '4.00', maxFare: '5.00' },
        { mode: 'motorcycle', lines: 1, currency: 'USD', minFare: '2.00', maxFare: '2.00' },
      ]);

      // --- A motorcycle ride for now: one passenger, offered to the motorcycle line only.
      const ask = (auth: string, body: object) =>
        http()
          .post('/api/v1/me/taxi-rides')
          .set('Authorization', auth)
          .send({
            kind: 'stretch',
            fromStopId: a.id,
            toStopId: b.id,
            address: 'Calle 3, casa azul, al lado de la panadería',
            passengers: 1,
            ...body,
          });
      const rider = await signIn();
      expect(reason(await ask(rider.auth, { mode: 'motorcycle', passengers: 2 }).expect(409))).toBe(
        'MOTORCYCLE_ONE_PASSENGER',
      );
      const ride = (await ask(rider.auth, { mode: 'motorcycle' }).expect(201)).body as TaxiRide;
      expect(ride).toMatchObject({
        kind: 'stretch',
        status: 'requested',
        mode: 'motorcycle',
        terminal: null,
        from: expect.objectContaining({ id: a.id }),
        to: expect.objectContaining({ id: b.id }),
        scheduledFor: null,
        fare: null,
      });
      // No address written: the pickup is the origin stop itself; a too-short one is still refused.
      const walker = await signIn();
      const short = await ask(walker.auth, { mode: 'motorcycle', address: 'abc' }).expect(400);
      expect(short.body).toBeDefined();
      const atStop = (
        await http()
          .post('/api/v1/me/taxi-rides')
          .set('Authorization', walker.auth)
          .send({
            kind: 'stretch',
            fromStopId: a.id,
            toStopId: b.id,
            mode: 'motorcycle',
            passengers: 1,
          })
          .expect(201)
      ).body as TaxiRide;
      expect(atStop.address).toBe(a.name);
      await http()
        .post(`/api/v1/me/taxi-rides/${atStop.id}/cancel`)
        .set('Authorization', walker.auth)
        .send({})
        .expect(200);
      const board = async (owner: { auth: string }) =>
        (await http().get('/api/v1/me/taxi').set('Authorization', owner.auth).expect(200))
          .body as DriverTaxiBoard;
      expect((await board(motos.owner)).requests.map((r) => r.id)).toContain(ride.id);
      expect((await board(taxis.owner)).requests.map((r) => r.id)).not.toContain(ride.id);
      // No RCV policy on record: the vehicle takes no rides until staff register it.
      const policy = `${motos.url}/vehicles/${motos.vehicle.id}/documents/insurance`;
      await http().delete(policy).set('Authorization', motos.owner.auth).expect(200);
      const withoutPolicy = await http()
        .post(`/api/v1/me/taxi/rides/${ride.id}/accept`)
        .set('Authorization', motos.owner.auth)
        .send({ organizationId: motos.id, vehicleId: motos.vehicle.id })
        .expect(409);
      expect(reason(withoutPolicy)).toBe('VEHICLE_INSURANCE_EXPIRED');
      // Staff see the gap, to chase the line before drivers notice.
      const staff = await signIn('admin');
      const gaps = (
        await http()
          .get('/api/v1/admin/vehicles/rcv-gaps')
          .set('Authorization', staff.auth)
          .expect(200)
      ).body as RcvGap[];
      expect(gaps.find((g) => g.vehicle.id === motos.vehicle.id)).toMatchObject({
        status: 'missing',
        expiredOn: null,
        organization: { id: motos.id },
      });
      await http()
        .get('/api/v1/admin/vehicles/rcv-gaps')
        .set('Authorization', motos.owner.auth)
        .expect(403);
      await http()
        .put(policy)
        .set('Authorization', motos.owner.auth)
        .send({ number: 'RCV-1', expiresOn: '2035-01-01' })
        .expect(200);
      expect(
        (
          (
            await http()
              .get('/api/v1/admin/vehicles/rcv-gaps')
              .set('Authorization', staff.auth)
              .expect(200)
          ).body as RcvGap[]
        ).some((g) => g.vehicle.id === motos.vehicle.id),
      ).toBe(false);
      // Taking it: the line's fixed fare, no quote.
      const accepted = (
        await http()
          .post(`/api/v1/me/taxi/rides/${ride.id}/accept`)
          .set('Authorization', motos.owner.auth)
          .send({ organizationId: motos.id, vehicleId: motos.vehicle.id })
          .expect(200)
      ).body as OperatorTaxiRide;
      expect(accepted).toMatchObject({
        kind: 'stretch',
        fare: { amount: '2.00', currency: 'USD' },
      });

      // --- A car booked for tomorrow does not keep the driver from taking a ride now.
      const tomorrow = new Date(Date.now() + 24 * 3600_000).toISOString();
      const early = await signIn();
      const booked = (
        await ask(early.auth, { mode: 'car', passengers: 2, scheduledFor: tomorrow }).expect(201)
      ).body as TaxiRide;
      expect(booked.scheduledFor).not.toBeNull();
      const accept = (rideId: string) =>
        http()
          .post(`/api/v1/me/taxi/rides/${rideId}/accept`)
          .set('Authorization', taxis.owner.auth)
          .send({ organizationId: taxis.id, vehicleId: taxis.vehicle.id });
      expect(((await accept(booked.id).expect(200)).body as OperatorTaxiRide).fare).toEqual({
        amount: '5.00',
        currency: 'USD',
      });
      const now = await signIn();
      const soon = (await ask(now.auth, { mode: 'car' }).expect(201)).body as TaxiRide;
      await accept(soon.id).expect(200);
      const driving = await board(taxis.owner);
      expect(driving.current?.id).toBe(soon.id);
      expect(driving.upcoming.map((r) => r.id)).toEqual([booked.id]);
      // A second ride for now: the driver is already on one.
      const another = await signIn();
      const third = (await ask(another.auth, { mode: 'car' }).expect(201)).body as TaxiRide;
      expect(reason(await accept(third.id).expect(409))).toBe('DRIVER_BUSY');

      // --- Pausing the zone stops new rides and hides the options.
      await http()
        .patch(`/api/v1/admin/zones/${area.id}`)
        .set('Authorization', admin.auth)
        .send({ status: 'paused' })
        .expect(200);
      const late = await signIn();
      expect(reason(await ask(late.auth, { mode: 'car' }).expect(409))).toBe('ZONE_NOT_ACTIVE');
      expect(
        (
          await http()
            .get('/api/v1/taxi/stretch-options')
            .query({ from: a.id, to: b.id })
            .expect(200)
        ).body,
      ).toEqual([]);
    },
  );
  it(
    'pays stretch rides with a trip pack and earns the line its fare when done',
    { timeout: 30_000 },
    async () => {
      const admin = await signIn('admin');
      const db = app.get(DatabaseService).db;
      const stop = async (name: string) =>
        (
          await http()
            .post('/api/v1/admin/stops')
            .set('Authorization', admin.auth)
            .send({
              kind: 'stop',
              name: `${name} ${run}`,
              city: `${name} ${run}`,
              state: 'Bolívar',
            })
            .expect(201)
        ).body as Stop;
      const a = await stop('Paquete moto A');
      const b = await stop('Paquete moto B');
      const area = await zoneWith(admin.auth, 'Paquete moto', [a.id, b.id]);
      const owner = await signIn();
      const { organization } = (
        await http()
          .post('/api/v1/organizations')
          .set('Authorization', owner.auth)
          .send({
            type: 'moto_line',
            legalName: `Motos paquete ${run}`,
            rif: `J-${randomInt(10_000_000, 99_999_999)}-${randomInt(0, 9)}`,
          })
          .expect(201)
      ).body as { organization: { id: string } };
      await http()
        .post(`/api/v1/admin/organizations/${organization.id}/review`)
        .set('Authorization', admin.auth)
        .send({ decision: 'approve' })
        .expect(200);
      // The owner also drives: online ("en línea") to see and take requests.
      await http()
        .put('/api/v1/me/taxi/availability')
        .set('Authorization', owner.auth)
        .send({ online: true })
        .expect(200);
      const url = `/api/v1/organizations/${organization.id}`;
      const vehicle = (
        await http()
          .post(`${url}/vehicles`)
          .set('Authorization', owner.auth)
          .send({ plate: `MP${randomInt(100, 999)}AB` })
          .expect(201)
      ).body as FleetVehicle;
      // A vehicle takes rides only with an RCV policy on record.
      await http()
        .put(`${url}/vehicles/${vehicle.id}/documents/insurance`)
        .set('Authorization', owner.auth)
        .send({ number: 'RCV-1', expiresOn: '2035-01-01' })
        .expect(200);
      await http()
        .put(`${url}/taxi/stretch-fares`)
        .set('Authorization', owner.auth)
        .send({
          fares: [{ stopIds: [a.id, b.id], mode: 'motorcycle', amount: '2.00', currency: 'USD' }],
        })
        .expect(200);

      // A paid motorcycle pack of the stretch.
      const product = (
        await http()
          .post('/api/v1/admin/trip-pack-products')
          .set('Authorization', admin.auth)
          .send({
            zoneId: area.id,
            stopIds: [a.id, b.id],
            mode: 'motorcycle',
            trips: 5,
            price: '8',
            currency: 'USD',
            // The platform pays at most 1.50 per trip, whatever the line charges.
            maxFare: '1.50',
          })
          .expect(201)
      ).body as { id: string };
      const rider = await signIn();
      const pack = (
        await http()
          .post('/api/v1/me/trip-packs')
          .set('Authorization', rider.auth)
          .send({ productId: product.id })
          .expect(201)
      ).body as { id: string; code: string };
      const payment = (
        await http()
          .post(`/api/v1/me/trip-packs/${pack.id}/payments`)
          .set('Authorization', rider.auth)
          .send({ method: 'usdt' })
          .expect(201)
      ).body as { id: string };
      await http()
        .post(`/api/v1/me/payments/${payment.id}/simulate`)
        .set('Authorization', rider.auth)
        .send({})
        .expect(200);
      const remaining = async () =>
        (
          (
            await http()
              .get(`/api/v1/me/trip-packs/${pack.id}`)
              .set('Authorization', rider.auth)
              .expect(200)
          ).body as { remaining: number }
        ).remaining;
      const ask = () =>
        http().post('/api/v1/me/taxi-rides').set('Authorization', rider.auth).send({
          kind: 'stretch',
          fromStopId: b.id,
          toStopId: a.id,
          mode: 'motorcycle',
          passengers: 1,
          address: 'Esquina de la plaza, casa verde',
          tripPackId: pack.id,
        });

      // Only lines that accept packs ride with them.
      expect(reason(await ask().expect(409))).toBe('TRIP_PACK_NOT_VALID_HERE');
      await http()
        .put(`/api/v1/admin/organizations/${organization.id}/policy`)
        .set('Authorization', admin.auth)
        .send({ commissionRate: null, refundTiers: null, acceptsTripPacks: true })
        .expect(200);

      // Asking spends the trip; cancelling before a line takes it gives it back.
      const first = (await ask().expect(201)).body as TaxiRide;
      expect(first.tripPack).toEqual({ id: pack.id, code: pack.code });
      expect(await remaining()).toBe(4);
      const board = (
        await http().get('/api/v1/me/taxi').set('Authorization', owner.auth).expect(200)
      ).body as DriverTaxiBoard;
      expect(board.requests.find((r) => r.id === first.id)?.paidWithPack).toBe(true);
      await http()
        .post(`/api/v1/me/taxi-rides/${first.id}/cancel`)
        .set('Authorization', rider.auth)
        .expect(200);
      expect(await remaining()).toBe(5);

      // A request nobody takes in time gives the trip back too.
      const unanswered = (await ask().expect(201)).body as TaxiRide;
      await db
        .update(taxiRides)
        .set({ expiresAt: new Date(Date.now() - 60_000) })
        .where(eq(taxiRides.id, unanswered.id));
      await http().get('/api/v1/me/taxi-rides').set('Authorization', rider.auth).expect(200);
      expect(await remaining()).toBe(5);

      // Taken, ridden and completed: the line earns its fare, the platform collected the pack.
      const ride = (await ask().expect(201)).body as TaxiRide;
      const step = (path: string, body?: object) =>
        http()
          .post(`/api/v1/me/taxi/rides/${ride.id}/${path}`)
          .set('Authorization', owner.auth)
          .send(body ?? {})
          .expect(200);
      await step('accept', { organizationId: organization.id, vehicleId: vehicle.id });
      // Paid with a pack: the ride starts only with the code the passenger sees in the app.
      expect(ride.pickupCode).toMatch(/^\d{4}$/);
      const pickUp = (pickupCode?: string) =>
        http()
          .post(`/api/v1/me/taxi/rides/${ride.id}/pickup`)
          .set('Authorization', owner.auth)
          .send(pickupCode ? { pickupCode } : {});
      expect(reason(await pickUp().expect(409))).toBe('TAXI_PICKUP_CODE_WRONG');
      const wrong = ride.pickupCode === '0000' ? '1111' : '0000';
      expect(reason(await pickUp(wrong).expect(409))).toBe('TAXI_PICKUP_CODE_WRONG');
      await pickUp(ride.pickupCode!).expect(200);
      await step('complete');
      expect(await remaining()).toBe(4);
      const entries = await db
        .select()
        .from(settlementEntries)
        .where(eq(settlementEntries.taxiRideId, ride.id));
      expect(entries).toEqual([
        expect.objectContaining({
          kind: 'booking',
          // The line's fare is 2.00; the pack caps what the platform pays at 1.50.
          gross: '1.50',
          collectedBy: 'platform',
          paymentMethod: 'trip_pack',
          organizationId: organization.id,
          bookingId: null,
        }),
      ]);
      const listed = (
        await http().get(`${url}/settlement/entries`).set('Authorization', owner.auth).expect(200)
      ).body as { taxiRideId: string | null; bookingCode: string; route: { name: string } }[];
      expect(listed.find((e) => e.taxiRideId === ride.id)).toMatchObject({
        bookingCode: expect.stringMatching(/^TAXI-/),
        route: { name: expect.stringContaining('Moto') },
      });
    },
  );

  it(
    'charges a late cancellation on the next ride, for the line that went out',
    { timeout: 30_000 },
    async () => {
      const admin = await signIn('admin');
      const db = app.get(DatabaseService).db;
      const stop = async (name: string) =>
        (
          await http()
            .post('/api/v1/admin/stops')
            .set('Authorization', admin.auth)
            .send({
              kind: 'stop',
              name: `${name} ${run}`,
              city: `${name} ${run}`,
              state: 'Bolívar',
            })
            .expect(201)
        ).body as Stop;
      const a = await stop('Tasa A');
      const b = await stop('Tasa B');
      await zoneWith(admin.auth, 'Tasa', [a.id, b.id]);
      const line = async (amount: string) => {
        const owner = await signIn();
        const { organization } = (
          await http()
            .post('/api/v1/organizations')
            .set('Authorization', owner.auth)
            .send({
              type: 'moto_line',
              legalName: `Motos tasa ${run} ${amount}`,
              rif: `J-${randomInt(10_000_000, 99_999_999)}-${randomInt(0, 9)}`,
            })
            .expect(201)
        ).body as { organization: { id: string } };
        await http()
          .post(`/api/v1/admin/organizations/${organization.id}/review`)
          .set('Authorization', admin.auth)
          .send({ decision: 'approve' })
          .expect(200);
        // The owner also drives: online ("en línea") to see and take requests.
        await http()
          .put('/api/v1/me/taxi/availability')
          .set('Authorization', owner.auth)
          .send({ online: true })
          .expect(200);
        // A known commission, whatever the platform default is.
        await http()
          .put(`/api/v1/admin/organizations/${organization.id}/policy`)
          .set('Authorization', admin.auth)
          .send({ commissionRate: '10.00', refundTiers: null })
          .expect(200);
        const url = `/api/v1/organizations/${organization.id}`;
        const vehicle = (
          await http()
            .post(`${url}/vehicles`)
            .set('Authorization', owner.auth)
            .send({ plate: `MF${randomInt(100, 999)}AB` })
            .expect(201)
        ).body as FleetVehicle;
        // A vehicle takes rides only with an RCV policy on record.
        await http()
          .put(`${url}/vehicles/${vehicle.id}/documents/insurance`)
          .set('Authorization', owner.auth)
          .send({ number: 'RCV-1', expiresOn: '2035-01-01' })
          .expect(200);
        await http()
          .put(`${url}/taxi/stretch-fares`)
          .set('Authorization', owner.auth)
          .send({ fares: [{ stopIds: [a.id, b.id], mode: 'motorcycle', amount, currency: 'USD' }] })
          .expect(200);
        const step = (rideId: string, path: string) =>
          http()
            .post(`/api/v1/me/taxi/rides/${rideId}/${path}`)
            .set('Authorization', owner.auth)
            .send(
              path === 'accept' ? { organizationId: organization.id, vehicleId: vehicle.id } : {},
            )
            .expect(200);
        return { id: organization.id, owner, step };
      };
      const first = await line('2.00');
      const second = await line('3.00');
      const rider = await signIn();
      const ask = async (body: object = {}) =>
        (
          await http()
            .post('/api/v1/me/taxi-rides')
            .set('Authorization', rider.auth)
            .send({
              kind: 'stretch',
              fromStopId: a.id,
              toStopId: b.id,
              mode: 'motorcycle',
              passengers: 1,
              address: 'Frente a la bodega, casa blanca',
              ...body,
            })
            .expect(201)
        ).body as TaxiRide;
      const cancel = async (rideId: string) =>
        (
          await http()
            .post(`/api/v1/me/taxi-rides/${rideId}/cancel`)
            .set('Authorization', rider.auth)
            .expect(200)
        ).body as TaxiRide;
      const fees = async () =>
        (await http().get('/api/v1/me/taxi-fees').set('Authorization', rider.auth).expect(200))
          .body as PendingRideFee[];
      const takenAgo = (rideId: string, minutes: number) =>
        db
          .update(taxiRides)
          .set({ acceptedAt: new Date(Date.now() - minutes * 60_000) })
          .where(eq(taxiRides.id, rideId));

      // --- "Hoy voy a...": a driver announces the stretch; passengers see the time and those
      // already waiting are told (ADR-323).
      const announce = (auth: string, body: object) =>
        http().post('/api/v1/me/taxi/announcements').set('Authorization', auth).send(body);
      const departsAt = new Date(Date.now() + 60 * 60_000).toISOString();
      const mine = (
        await http()
          .get('/api/v1/me/taxi/announcements')
          .set('Authorization', first.owner.auth)
          .expect(200)
      ).body as DriverAnnouncements;
      expect(mine.options.map((o) => `${o.from.id}>${o.to.id}`).sort()).toEqual(
        [`${a.id}>${b.id}`, `${b.id}>${a.id}`].sort(),
      );
      // A device is what makes the notice leave a trace the test can see.
      await http()
        .post('/api/v1/me/push-devices')
        .set('Authorization', rider.auth)
        .send({
          token: `ExponentPushToken[rider${randomUUID().slice(0, 8)}]`,
          app: 'passenger',
          platform: 'android',
          locale: 'es',
        })
        .expect(204);
      const waiting = await ask();
      const stretch = { fromStopId: a.id, toStopId: b.id, mode: 'motorcycle', departsAt };
      // Somebody whose line has no fare there cannot announce it.
      expect(reason(await announce(rider.auth, stretch).expect(409))).toBe(
        'TAXI_STRETCH_NOT_SERVED',
      );
      await announce(first.owner.auth, stretch).expect(201);
      const seen = async (from: string, to: string) =>
        (
          (await http().get('/api/v1/taxi/stretch-options').query({ from, to }).expect(200))
            .body as StretchOption[]
        ).find((o) => o.mode === 'motorcycle')?.announced;
      expect(await seen(a.id, b.id)).toEqual([departsAt]);
      expect(await seen(b.id, a.id)).toBeUndefined();
      await app.get(NotificationsService).settled();
      expect(
        (
          await db
            .select({ kind: notifications.kind })
            .from(notifications)
            .where(
              and(eq(notifications.userId, rider.user.id), eq(notifications.reference, waiting.id)),
            )
        ).map((n) => n.kind),
      ).toContain('taxi_driver_announced');
      // Three at a time; cancelling one makes room.
      await announce(first.owner.auth, stretch).expect(201);
      await announce(first.owner.auth, stretch).expect(201);
      expect(reason(await announce(first.owner.auth, stretch).expect(409))).toBe(
        'ANNOUNCEMENT_LIMIT',
      );
      const all = (
        await http()
          .get('/api/v1/me/taxi/announcements')
          .set('Authorization', first.owner.auth)
          .expect(200)
      ).body as DriverAnnouncements;
      for (const item of all.announcements) {
        await http()
          .post(`/api/v1/me/taxi/announcements/${item.id}/cancel`)
          .set('Authorization', first.owner.auth)
          .expect(200);
      }
      expect(await seen(a.id, b.id)).toBeUndefined();
      await cancel(waiting.id);

      // --- Within 5 minutes of being taken: free. The passenger sees until when, and the fee.
      const quick = await ask();
      await first.step(quick.id, 'accept');
      const shown = (
        await http()
          .get(`/api/v1/me/taxi-rides/${quick.id}`)
          .set('Authorization', rider.auth)
          .expect(200)
      ).body as TaxiRide;
      // The first fee is the early one: half of the 50 % (ADR-328).
      expect(shown.lateCancellationFee).toEqual({ amount: '0.50', currency: 'USD' });
      expect(Date.parse(shown.freeCancellationUntil!) - Date.parse(shown.acceptedAt!)).toBe(
        5 * 60_000,
      );
      expect(Date.parse(shown.lateCancellationEndsAt!) - Date.parse(shown.acceptedAt!)).toBe(
        20 * 60_000,
      );
      await cancel(quick.id);
      expect(await fees()).toEqual([]);

      // --- Booked for tomorrow: free until 30 minutes before, however long ago it was taken.
      const booked = await ask({
        scheduledFor: new Date(Date.now() + 24 * 3600_000).toISOString(),
      });
      await first.step(booked.id, 'accept');
      await takenAgo(booked.id, 10);
      await cancel(booked.id);
      expect(await fees()).toEqual([]);

      // --- The driver is late (not picked up 20 minutes after taking it): free again.
      const slow = await ask();
      await first.step(slow.id, 'accept');
      await takenAgo(slow.id, 25);
      expect((await cancel(slow.id)).status).toBe('cancelled');
      expect(await fees()).toEqual([]);

      // --- Taken and abandoned for hours: it closes on its own, so the passenger can ask again.
      const abandoned = await ask();
      await first.step(abandoned.id, 'accept');
      await takenAgo(abandoned.id, 3 * 60);
      const closed = (
        await http()
          .get(`/api/v1/me/taxi-rides/${abandoned.id}`)
          .set('Authorization', rider.auth)
          .expect(200)
      ).body as TaxiRide;
      expect(closed.status).toBe('cancelled');
      expect(await fees()).toEqual([]);

      // --- Just after the free minutes the fee is 25 %; 10 minutes later, the whole 50 %.
      const earlyFee = await ask();
      await first.step(earlyFee.id, 'accept');
      await takenAgo(earlyFee.id, 6);
      const feeNow = async (id: string) =>
        (
          (
            await http()
              .get(`/api/v1/me/taxi-rides/${id}`)
              .set('Authorization', rider.auth)
              .expect(200)
          ).body as TaxiRide
        ).lateCancellationFee;
      expect(await feeNow(earlyFee.id)).toEqual({ amount: '0.50', currency: 'USD' });
      await takenAgo(earlyFee.id, 16);
      expect(await feeNow(earlyFee.id)).toEqual({ amount: '1.00', currency: 'USD' });
      await db
        .update(taxiRides)
        .set({ status: 'cancelled', cancelledAt: new Date() })
        .where(eq(taxiRides.id, earlyFee.id));

      // --- Later: 50 % of the line's fare, owed until the next ride.
      const late = await ask();
      await first.step(late.id, 'accept');
      await takenAgo(late.id, 16);
      await cancel(late.id);
      expect(await fees()).toEqual([expect.objectContaining({ amount: '1.00', currency: 'USD' })]);

      // The next ride, with another line: its driver sees the fee and collects it in cash.
      const next = await ask();
      expect(next.feesDue).toEqual([{ amount: '1.00', currency: 'USD' }]);
      const board = (
        await http().get('/api/v1/me/taxi').set('Authorization', second.owner.auth).expect(200)
      ).body as DriverTaxiBoard;
      expect(board.requests.find((r) => r.id === next.id)?.feesDue).toEqual([
        { amount: '1.00', currency: 'USD' },
      ]);
      await second.step(next.id, 'accept');
      await second.step(next.id, 'pickup');
      await second.step(next.id, 'complete');
      expect(await fees()).toEqual([]);
      // The first line earns all of it (ADR-029: no commission); the second owes what it collected.
      const entries = await db
        .select()
        .from(settlementEntries)
        .where(eq(settlementEntries.taxiRideId, late.id));
      expect(entries).toHaveLength(2);
      expect(entries).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            organizationId: first.id,
            kind: 'ride_cancellation_fee',
            collectedBy: 'platform',
            paymentMethod: 'cash',
            gross: '1.00',
            commission: '0.00',
            earned: '1.00',
          }),
          expect.objectContaining({
            organizationId: second.id,
            kind: 'ride_cancellation_fee',
            collectedBy: 'operator',
            gross: '1.00',
            commission: '0.00',
            earned: '0.00',
          }),
        ]),
      );
      const [charged] = await db
        .select()
        .from(rideCancellationFees)
        .where(eq(rideCancellationFees.cancelledRideId, late.id));
      expect(charged?.chargedRideId).toBe(next.id);
      // The second line only passed the money on: it is not a sale in its reports.
      const sales = (
        await http()
          .get(`/api/v1/organizations/${second.id}/reports/sales`)
          .set('Authorization', second.owner.auth)
          .expect(200)
      ).body as { totals: unknown[] };
      expect(sales.totals).toEqual([]);
      // Already charged: a later ride owes nothing.
      expect((await ask()).feesDue).toEqual([]);
      const last = (
        await http().get('/api/v1/me/taxi-rides').set('Authorization', rider.auth).expect(200)
      ).body as TaxiRide[];
      await cancel(last[0]!.id);

      // --- The same line collects its own fee: it keeps it and owes nothing.
      const again = await ask();
      await second.step(again.id, 'accept');
      await takenAgo(again.id, 16);
      await cancel(again.id);
      // The passenger does not pay it: the driver says so, it stays owed and nothing is recorded.
      const unpaid = await ask();
      await second.step(unpaid.id, 'accept');
      await second.step(unpaid.id, 'pickup');
      await http()
        .post(`/api/v1/me/taxi/rides/${unpaid.id}/complete`)
        .set('Authorization', second.owner.auth)
        .send({ feesCollected: false })
        .expect(200);
      expect(await fees()).toEqual([expect.objectContaining({ amount: '1.50' })]);
      expect(
        await db.select().from(settlementEntries).where(eq(settlementEntries.taxiRideId, again.id)),
      ).toEqual([]);
      const following = await ask();
      expect(following.feesDue).toEqual([{ amount: '1.50', currency: 'USD' }]);
      await second.step(following.id, 'accept');
      await second.step(following.id, 'pickup');
      await second.step(following.id, 'complete');
      expect(
        await db.select().from(settlementEntries).where(eq(settlementEntries.taxiRideId, again.id)),
      ).toEqual([
        expect.objectContaining({
          organizationId: second.id,
          collectedBy: 'operator',
          gross: '1.50',
          commission: '0.00',
          earned: '1.50',
        }),
      ]);
    },
  );

  it(
    'balances cancellations: a no-show costs the passenger, late releases cost the driver',
    { timeout: 40_000 },
    async () => {
      const admin = await signIn('admin');
      const db = app.get(DatabaseService).db;
      const stop = async (name: string) =>
        (
          await http()
            .post('/api/v1/admin/stops')
            .set('Authorization', admin.auth)
            .send({
              kind: 'stop',
              name: `${name} ${run}`,
              city: `${name} ${run}`,
              state: 'Bolívar',
            })
            .expect(201)
        ).body as Stop;
      const a = await stop('Equilibrio A');
      const b = await stop('Equilibrio B');
      await zoneWith(admin.auth, 'Equilibrio', [a.id, b.id]);
      const owner = await signIn();
      const { organization } = (
        await http()
          .post('/api/v1/organizations')
          .set('Authorization', owner.auth)
          .send({
            type: 'moto_line',
            legalName: `Motos equilibrio ${run}`,
            rif: `J-${randomInt(10_000_000, 99_999_999)}-${randomInt(0, 9)}`,
          })
          .expect(201)
      ).body as { organization: { id: string } };
      await http()
        .post(`/api/v1/admin/organizations/${organization.id}/review`)
        .set('Authorization', admin.auth)
        .send({ decision: 'approve' })
        .expect(200);
      await http()
        .put('/api/v1/me/taxi/availability')
        .set('Authorization', owner.auth)
        .send({ online: true })
        .expect(200);
      const url = `/api/v1/organizations/${organization.id}`;
      const vehicle = (
        await http()
          .post(`${url}/vehicles`)
          .set('Authorization', owner.auth)
          .send({ plate: `MQ${randomInt(100, 999)}AB` })
          .expect(201)
      ).body as FleetVehicle;
      await http()
        .put(`${url}/vehicles/${vehicle.id}/documents/insurance`)
        .set('Authorization', owner.auth)
        .send({ number: 'RCV-1', expiresOn: '2035-01-01' })
        .expect(200);
      await http()
        .put(`${url}/taxi/stretch-fares`)
        .set('Authorization', owner.auth)
        .send({
          fares: [{ stopIds: [a.id, b.id], mode: 'motorcycle', amount: '4.00', currency: 'USD' }],
        })
        .expect(200);
      const driverStep = (rideId: string, path: string) =>
        http()
          .post(`/api/v1/me/taxi/rides/${rideId}/${path}`)
          .set('Authorization', owner.auth)
          .send(
            path === 'accept' ? { organizationId: organization.id, vehicleId: vehicle.id } : {},
          );
      const rider = await signIn();
      await http()
        .post('/api/v1/me/push-devices')
        .set('Authorization', rider.auth)
        .send({
          token: `ExponentPushToken[rider${randomUUID().slice(0, 8)}]`,
          app: 'passenger',
          platform: 'android',
          locale: 'es',
        })
        .expect(204);
      const ask = async () =>
        (
          await http()
            .post('/api/v1/me/taxi-rides')
            .set('Authorization', rider.auth)
            .send({
              kind: 'stretch',
              fromStopId: a.id,
              toStopId: b.id,
              mode: 'motorcycle',
              passengers: 1,
              address: 'Frente a la bodega, casa blanca',
            })
            .expect(201)
        ).body as TaxiRide;
      const fees = async () =>
        (await http().get('/api/v1/me/taxi-fees').set('Authorization', rider.auth).expect(200))
          .body as PendingRideFee[];
      const takenAgo = (rideId: string, minutes: number) =>
        db
          .update(taxiRides)
          .set({ acceptedAt: new Date(Date.now() - minutes * 60_000) })
          .where(eq(taxiRides.id, rideId));
      // A released ride is open again; the passenger may have one open request at a time.
      const withdraw = (rideId: string) =>
        http()
          .post(`/api/v1/me/taxi-rides/${rideId}/cancel`)
          .set('Authorization', rider.auth)
          .expect(200);
      const releases = () =>
        db
          .select()
          .from(taxiDriverReleases)
          .where(eq(taxiDriverReleases.driverUserId, owner.user.id));

      // --- The passenger did not show up: too early at 5 minutes, at 11 the fee is owed.
      const noShow = await ask();
      await driverStep(noShow.id, 'accept').expect(200);
      await takenAgo(noShow.id, 5);
      await driverStep(noShow.id, 'no-show')
        .expect(409)
        .expect((res) => expect(res.body.error.reason).toBe('TAXI_NO_SHOW_TOO_EARLY'));
      await takenAgo(noShow.id, 11);
      await driverStep(noShow.id, 'no-show').expect(204);
      expect(await fees()).toEqual([expect.objectContaining({ amount: '2.00', currency: 'USD' })]);
      await driverStep(noShow.id, 'no-show').expect(409);
      expect(
        (
          await http()
            .get(`/api/v1/me/taxi-rides/${noShow.id}`)
            .set('Authorization', rider.auth)
            .expect(200)
        ).body,
      ).toMatchObject({ status: 'cancelled' });

      // --- Giving a ride back within the free minutes costs nothing and is not a strike.
      const quick = await ask();
      await driverStep(quick.id, 'accept').expect(200);
      await driverStep(quick.id, 'release').expect(204);
      await withdraw(quick.id);
      expect(await releases()).toEqual([
        expect.objectContaining({ rideId: quick.id, late: false }),
      ]);
      await app.get(NotificationsService).settled();
      expect(
        await db
          .select({ kind: notifications.kind })
          .from(notifications)
          .where(
            and(eq(notifications.userId, rider.user.id), eq(notifications.reference, quick.id)),
          ),
      ).toEqual(expect.arrayContaining([{ kind: 'taxi_driver_released' }]));

      // --- Still nobody after a few minutes: the passenger is told once (ADR-321).
      const waiting = await ask();
      await db
        .update(taxiRides)
        .set({ createdAt: new Date(Date.now() - 6 * 60_000) })
        .where(eq(taxiRides.id, waiting.id));
      await app.get(TaxiService).sweepExpired();
      await app.get(TaxiService).sweepExpired();
      await app.get(NotificationsService).settled();
      expect(
        (
          await db
            .select({ kind: notifications.kind })
            .from(notifications)
            .where(
              and(eq(notifications.userId, rider.user.id), eq(notifications.reference, waiting.id)),
            )
        ).filter((n) => n.kind === 'taxi_no_driver'),
      ).toHaveLength(1);
      await withdraw(waiting.id);

      // --- Late releases are strikes; on the platform's own line they also cost 25 % of the fare.
      const late = await ask();
      await driverStep(late.id, 'accept').expect(200);
      await takenAgo(late.id, 6);
      await db
        .update(organizations)
        .set({ operatedByPlatform: true })
        .where(eq(organizations.id, organization.id));
      await driverStep(late.id, 'release').expect(204);
      await withdraw(late.id);
      await db
        .update(organizations)
        .set({ operatedByPlatform: false })
        .where(eq(organizations.id, organization.id));
      expect(
        await db.select().from(settlementEntries).where(eq(settlementEntries.taxiRideId, late.id)),
      ).toEqual([
        expect.objectContaining({
          kind: 'ride_driver_penalty',
          collectedBy: 'operator',
          payee: 'driver',
          commission: '1.00',
          earned: '-1.00',
        }),
      ]);
      // On a company's line the same release only counts.
      for (let i = 0; i < 2; i++) {
        const again = await ask();
        await driverStep(again.id, 'accept').expect(200);
        await takenAgo(again.id, 6);
        await driverStep(again.id, 'release').expect(204);
        await withdraw(again.id);
        expect(
          await db
            .select()
            .from(settlementEntries)
            .where(eq(settlementEntries.taxiRideId, again.id)),
        ).toEqual([]);
      }
      expect((await releases()).filter((r) => r.late)).toHaveLength(3);

      // --- Three late releases within a day: no more rides for a while.
      const blocked = await ask();
      await driverStep(blocked.id, 'accept')
        .expect(409)
        .expect((res) => expect(res.body.error.reason).toBe('DRIVER_RELEASE_COOLDOWN'));
    },
  );
});
