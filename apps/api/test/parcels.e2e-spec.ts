import { randomInt, randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import {
  todayInVenezuela,
  type AuthResponse,
  type OrganizationMembershipSummary,
  type OtpChallengeResponse,
  type Parcel,
  type ParcelTracking,
  type Route,
  type Stop,
} from '@vtp/shared-types';
import { eq } from 'drizzle-orm';
import request from 'supertest';
import { DatabaseService } from '../src/database/database.service.js';
import { auditEvents } from '../src/modules/audit/audit.schema.js';
import { users } from '../src/modules/identity/identity.schema.js';
import { routeSchedules, routes } from '../src/modules/network/network.schema.js';
import { tripPositions, trips } from '../src/modules/bookings/bookings.schema.js';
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

describe.runIf(expectDatabase)('Parcels (e2e)', () => {
  let app: NestExpressApplication;
  const otp = new CapturingOtpSender();
  const http = () => request(app.getHttpServer());
  const run = randomUUID().slice(0, 8);

  beforeAll(async () => {
    process.env.AUTH_RATE_LIMIT_MAX = '1000';
    process.env.RATE_LIMIT_MAX = '10000';
    process.env.OTP_RESEND_SECONDS = '0';
    process.env.OTP_MAX_PER_HOUR = '100';
    // The carrier confirms each departure before it can be booked (ADR-208).
    process.env.DEPARTURE_CONFIRMATION_REQUIRED = 'true';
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
    delete process.env.DEPARTURE_CONFIRMATION_REQUIRED;
    await app?.close();
  });

  const signIn = async (email = `parcel-e2e-${randomUUID()}@example.com`) => {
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
    'registers, moves and delivers a parcel; the public sees only the status',
    { timeout: 30_000 },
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
            legalName: `Encomiendas ${run}`,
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

      const [schedule] = await db
        .select()
        .from(routeSchedules)
        .where(eq(routeSchedules.routeId, route.id));
      const serviceDate = new Date(Date.now() + 72 * 60 * 60 * 1000).toISOString().slice(0, 10);
      const bus = (
        await http()
          .post(`${org}/vehicles`)
          .set('Authorization', owner.auth)
          .send({ plate: `PA${run.slice(0, 6).toUpperCase()}` })
          .expect(201)
      ).body as { id: string };
      await http()
        .put(`${org}/vehicles/${bus.id}/documents/insurance`)
        .set('Authorization', owner.auth)
        .send({
          number: `RCV-${run}`,
          expiresOn: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10),
        })
        .expect(200);
      const confirmParcelDeparture = async (date: string) => {
        await http()
          .put(`${org}/dispatch/assignment`)
          .set('Authorization', owner.auth)
          .send({
            scheduleId: schedule!.id,
            serviceDate: date,
            vehicleId: bus.id,
            driverUserId: owner.user.id,
          })
          .expect(200);
        await http()
          .post(`${org}/dispatch/confirm`)
          .set('Authorization', owner.auth)
          .send({ scheduleId: schedule!.id, serviceDate: date })
          .expect(200);
      };
      const body = {
        routeId: route.id,
        scheduleId: schedule!.id,
        serviceDate,
        fromStopId: triunfo.id,
        toStopId: tucupita.id,
        senderName: 'María Pérez',
        senderPhone: '0414-1234567',
        receiverName: 'José Rojas',
        receiverPhone: '0424-7654321',
        description: 'Caja con repuestos',
        size: 'medium',
        amount: '3,50',
        currency: 'USD',
        payer: 'sender',
      };
      const pendingParcel = await http()
        .post(`${org}/parcels`)
        .set('Authorization', owner.auth)
        .send(body)
        .expect(409);
      expect(pendingParcel.body.error.reason).toBe('DEPARTURE_NOT_CONFIRMED');
      await confirmParcelDeparture(serviceDate);
      // Wrong direction, unknown departure and a stranger are refused.
      await http()
        .post(`${org}/parcels`)
        .set('Authorization', owner.auth)
        .send({ ...body, serviceDate: undefined })
        .expect(400);
      await http()
        .post(`${org}/parcels`)
        .set('Authorization', owner.auth)
        .send({ ...body, tripId: randomUUID() })
        .expect(400);
      await http()
        .post(`${org}/parcels`)
        .set('Authorization', owner.auth)
        .send({
          ...body,
          scheduleId: undefined,
          serviceDate: undefined,
          tripId: randomUUID(),
        })
        .expect(404);
      await http()
        .post(`${org}/parcels`)
        .set('Authorization', owner.auth)
        .send({ ...body, fromStopId: tucupita.id, toStopId: triunfo.id })
        .expect(400);
      const stranger = await signIn();
      await http()
        .post(`${org}/parcels`)
        .set('Authorization', stranger.auth)
        .send(body)
        .expect(404);

      const parcel = (
        await http().post(`${org}/parcels`).set('Authorization', owner.auth).send(body).expect(201)
      ).body as Parcel;
      expect(parcel.status).toBe('registered');
      expect(parcel.tripId).toBeTruthy();
      expect(parcel.trip?.serviceDate).toBe(serviceDate);
      expect(parcel.amount).toBe('3.50');
      expect(parcel.code).toMatch(/^[A-Z2-9]{8}$/);
      expect(parcel.pin).toMatch(/^\d{4}$/);

      expect(parcel.collectedAt).toBeNull();
      const collected = (
        await http()
          .post(`${org}/parcels/${parcel.id}/collect`)
          .set('Authorization', owner.auth)
          .send({})
          .expect(200)
      ).body as Parcel;
      expect(collected.collectedAt).toBeTruthy();
      await http()
        .post(`${org}/parcels/${parcel.id}/collect`)
        .set('Authorization', owner.auth)
        .send({})
        .expect(409);

      const explicitlyAssigned = (
        await http()
          .post(`${org}/parcels`)
          .set('Authorization', owner.auth)
          .send({
            ...body,
            scheduleId: undefined,
            serviceDate: undefined,
            tripId: parcel.tripId!,
          })
          .expect(201)
      ).body as Parcel;
      expect(explicitlyAssigned.tripId).toBe(parcel.tripId);

      // Simulate a dispatcher changing the driver: this invalidates the previous confirmation.
      await db
        .update(trips)
        .set({ driverUserId: null, confirmedAt: null, confirmedByUserId: null })
        .where(eq(trips.id, parcel.tripId!));
      // A driver cannot read the manifest until assigned; the assigned driver sees only cargo data.
      await http()
        .get(`/api/v1/me/driving/${parcel.tripId}/parcels`)
        .set('Authorization', owner.auth)
        .expect(404);
      await db
        .update(trips)
        .set({ driverUserId: owner.user.id })
        .where(eq(trips.id, parcel.tripId!));
      const driverManifest = (
        await http()
          .get(`/api/v1/me/driving/${parcel.tripId}/parcels`)
          .set('Authorization', owner.auth)
          .expect(200)
      ).body as import('@vtp/shared-types').DriverParcel[];
      expect(driverManifest).toHaveLength(2);
      expect(driverManifest.find((item) => item.id === parcel.id)).toMatchObject({
        id: parcel.id,
        code: parcel.code,
        description: 'Caja con repuestos',
        status: 'registered',
      });
      expect(JSON.stringify(driverManifest)).not.toMatch(/María|José|0414|0424|pin|receiverName/);
      await http()
        .get(`/api/v1/me/driving/${parcel.tripId}/parcels`)
        .set('Authorization', stranger.auth)
        .expect(404);

      // Cannot arrive before it was loaded, nor be delivered.
      await http()
        .post(`${org}/parcels/${parcel.id}/move`)
        .set('Authorization', owner.auth)
        .send({ to: 'arrived' })
        .expect(409);
      await http()
        .post(`${org}/parcels/${parcel.id}/deliver`)
        .set('Authorization', owner.auth)
        .send({ pin: parcel.pin })
        .expect(409);
      await http()
        .post(`${org}/parcels/${parcel.id}/move`)
        .set('Authorization', owner.auth)
        .send({ to: 'in_transit' })
        .expect(200);

      // The public sees the status without names, phones or contents.
      const tracking = (
        await http().get(`/api/v1/parcels/track/${parcel.code.toLowerCase()}`).expect(200)
      ).body as ParcelTracking;
      expect(tracking.status).toBe('in_transit');
      expect(tracking.from.city).toBe('El Triunfo');
      expect(JSON.stringify(tracking)).not.toMatch(/María|José|repuestos|0414|0424/);
      expect(tracking.live).toBeNull();
      expect(tracking.routeId).toBe(parcel.route.id);
      await http().get('/api/v1/parcels/track/NOEXISTE').expect(404);

      // The car carrying it (ADR-338): only on a route that shows its cars to the public, while the
      // trip is on the way, with the public lag.
      const trackLive = async () =>
        (
          (await http().get(`/api/v1/parcels/track/${parcel.code}`).expect(200))
            .body as ParcelTracking
        ).live;
      await db
        .update(trips)
        .set({ departedAt: new Date(Date.now() - 30 * 60_000) })
        .where(eq(trips.id, parcel.tripId!));
      await db.insert(tripPositions).values({
        tripId: parcel.tripId!,
        sharing: true,
        latitude: 8.3,
        longitude: -62.6,
        locatedAt: new Date(Date.now() - 30_000),
      });
      expect(await trackLive()).toBeNull(); // the line shows no map
      await db
        .update(routes)
        .set({ liveMap: 'ticket_holders' })
        .where(eq(routes.id, parcel.route.id));
      expect(await trackLive()).toBeNull(); // a sender holds no ticket
      await db.update(routes).set({ liveMap: 'public' }).where(eq(routes.id, parcel.route.id));
      expect((await trackLive())!.position).toMatchObject({ latitude: 8.3, longitude: -62.6 });
      await db.update(trips).set({ arrivedAt: new Date() }).where(eq(trips.id, parcel.tripId!));
      expect(await trackLive()).toBeNull(); // the trip is over
      await db.update(trips).set({ arrivedAt: null }).where(eq(trips.id, parcel.tripId!));
      await db.delete(tripPositions).where(eq(tripPositions.tripId, parcel.tripId!));
      await db.update(routes).set({ liveMap: 'off' }).where(eq(routes.id, parcel.route.id));

      // A wrong PIN changes nothing; the right one delivers, once.
      const wrong = parcel.pin === '0000' ? '1111' : '0000';
      await http()
        .post(`${org}/parcels/${parcel.id}/deliver`)
        .set('Authorization', owner.auth)
        .send({ pin: wrong })
        .expect(400);
      // Five wrong PINs lock the parcel, even for the right one (ADR-207), until the hour passes.
      for (let attempt = 0; attempt < 4; attempt += 1) {
        await http()
          .post(`${org}/parcels/${parcel.id}/deliver`)
          .set('Authorization', owner.auth)
          .send({ pin: wrong })
          .expect(400);
      }
      await http()
        .post(`${org}/parcels/${parcel.id}/deliver`)
        .set('Authorization', owner.auth)
        .send({ pin: parcel.pin })
        .expect(429);
      await db
        .update(auditEvents)
        .set({ createdAt: new Date(Date.now() - 2 * 3_600_000) })
        .where(eq(auditEvents.targetId, parcel.id));
      const delivered = (
        await http()
          .post(`${org}/parcels/${parcel.id}/deliver`)
          .set('Authorization', owner.auth)
          .send({ pin: parcel.pin })
          .expect(200)
      ).body as Parcel;
      expect(delivered.status).toBe('delivered');
      await http()
        .post(`${org}/parcels/${parcel.id}/deliver`)
        .set('Authorization', owner.auth)
        .send({ pin: parcel.pin })
        .expect(409);

      // A second parcel is cancelled with a reason; the list can filter by status.
      const second = (
        await http()
          .post(`${org}/parcels`)
          .set('Authorization', owner.auth)
          .send({ ...body, scheduleId: undefined, serviceDate: undefined })
          .expect(201)
      ).body as Parcel;
      expect(second.tripId).toBeNull();
      await http()
        .post(`${org}/parcels/${second.id}/move`)
        .set('Authorization', owner.auth)
        .send({ to: 'cancelled' })
        .expect(400);
      await http()
        .post(`${org}/parcels/${second.id}/move`)
        .set('Authorization', owner.auth)
        .send({ to: 'cancelled', reason: 'El cliente se arrepintió' })
        .expect(200);
      await http()
        .post(`${org}/parcels/${second.id}/collect`)
        .set('Authorization', owner.auth)
        .send({})
        .expect(409);
      const cancelled = (
        await http()
          .get(`${org}/parcels?status=cancelled`)
          .set('Authorization', owner.auth)
          .expect(200)
      ).body as Parcel[];
      expect(cancelled.map((p) => p.id)).toEqual([second.id]);
      const all = (await http().get(`${org}/parcels`).set('Authorization', owner.auth).expect(200))
        .body as Parcel[];
      expect(all).toHaveLength(3);

      // Cancelling a departure must cancel its undelivered parcels atomically.
      const departureDate = new Date(Date.now() + 96 * 60 * 60 * 1000).toISOString().slice(0, 10);
      await confirmParcelDeparture(departureDate);
      const departureParcel = (
        await http()
          .post(`${org}/parcels`)
          .set('Authorization', owner.auth)
          .send({
            ...body,
            serviceDate: departureDate,
          })
          .expect(201)
      ).body as Parcel;
      expect(departureParcel.tripId).toBeTruthy();
      await http()
        .post(`${org}/parcels/${departureParcel.id}/move`)
        .set('Authorization', owner.auth)
        .send({ to: 'in_transit' })
        .expect(200);
      const [concurrentCreation, cancelledDeparture] = await Promise.all([
        http()
          .post(`${org}/parcels`)
          .set('Authorization', owner.auth)
          .send({ ...body, serviceDate: departureDate }),
        http()
          .post(`${org}/dispatch/cancel`)
          .set('Authorization', owner.auth)
          .send({
            scheduleId: schedule!.id,
            serviceDate: departureDate,
            reason: 'La unidad presentó una falla mecánica',
          })
          .expect(200),
      ]);
      expect([201, 409]).toContain(concurrentCreation.status);
      expect(cancelledDeparture.body.tripId).toBe(departureParcel.tripId);
      if (concurrentCreation.status === 201) {
        expect(concurrentCreation.body.tripId).toBe(departureParcel.tripId);
      }
      const cancelledByTrip = (
        await http()
          .get(`${org}/parcels?status=cancelled`)
          .set('Authorization', owner.auth)
          .expect(200)
      ).body as Parcel[];
      const tripParcels = cancelledByTrip.filter((p) => p.tripId === departureParcel.tripId);
      expect(tripParcels.length).toBe(concurrentCreation.status === 201 ? 2 : 1);
      expect(
        tripParcels.every(
          (p) =>
            p.status === 'cancelled' && p.cancelReason === 'La unidad presentó una falla mecánica',
        ),
      ).toBe(true);
      const cancelledWithDeparture = tripParcels.find((p) => p.id === departureParcel.id);
      expect(cancelledWithDeparture).toMatchObject({
        status: 'cancelled',
        cancelReason: 'La unidad presentó una falla mecánica',
      });
      const publicCancelled = (
        await http().get(`/api/v1/parcels/track/${departureParcel.code}`).expect(200)
      ).body as ParcelTracking;
      expect(publicCancelled.status).toBe('cancelled');
    },
  );
});
