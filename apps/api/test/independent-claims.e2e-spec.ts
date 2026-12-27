import { randomInt, randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import type {
  AuthResponse,
  DriverTrip,
  IndependentLine,
  OpenDeparture,
  Organization,
  OrganizationMembershipSummary,
  Route,
  Stop,
} from '@vtp/shared-types';
import { and, eq } from 'drizzle-orm';
import request from 'supertest';
import { DatabaseService } from '../src/database/database.service.js';
import {
  bookingPassengers,
  bookings,
  trips as tripsTable,
} from '../src/modules/bookings/bookings.schema.js';
import { inboxNotices } from '../src/modules/notifications/notifications.schema.js';
import { NotificationsService } from '../src/modules/notifications/notifications.service.js';
import { vehicleDocuments, vehicles } from '../src/modules/fleet/fleet.schema.js';
import { routeSchedules as schedulesTable, routes } from '../src/modules/network/network.schema.js';
import { users } from '../src/modules/identity/identity.schema.js';
import { memberships } from '../src/modules/organizations/organizations.schema.js';

const expectDatabase = process.env.E2E_EXPECT_DATABASE === 'true';
const uniqueRif = () => `J-${randomInt(10_000_000, 99_999_999)}-${randomInt(0, 9)}`;

/** Independent drivers take free interurban departures of the platform's line (ADR-205). */
describe.runIf(expectDatabase)('Independent drivers take departures (e2e)', () => {
  let app: NestExpressApplication;
  const http = () => request(app.getHttpServer());
  const run = randomUUID().slice(0, 8);

  beforeAll(async () => {
    process.env.AUTH_RATE_LIMIT_MAX = '1000';
    process.env.RATE_LIMIT_MAX = '10000';
    const { AppModule } = await import('../src/app.module.js');
    const { configureApp } = await import('../src/app.setup.js');
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication<NestExpressApplication>();
    configureApp(app);
    await app.init();
  });

  afterAll(async () => {
    await app?.close();
  });

  const person = async (platformRole?: 'admin') => {
    const res = (
      await http()
        .post('/api/v1/auth/register')
        .send({
          email: `claims-${randomUUID()}@example.com`,
          password: 'una frase larga de prueba',
          firstName: 'Persona',
          lastName: 'Prueba',
          client: 'web',
          acceptTerms: true,
        })
        .expect(201)
    ).body as AuthResponse;
    if (platformRole) {
      await app
        .get(DatabaseService)
        .db.update(users)
        .set({ platformRole })
        .where(eq(users.id, res.user.id));
    }
    return { auth: `Bearer ${res.tokens.accessToken}`, user: res.user };
  };

  it('lists free departures, gives the first request the trip and lets the driver give it back', async () => {
    const db = app.get(DatabaseService).db;
    const admin = await person('admin');
    const first = await http()
      .post('/api/v1/admin/independent-lines')
      .set('Authorization', admin.auth)
      .send({
        type: 'taxi_line',
        legalName: `VTP Taxis ${run}`,
        tradeName: 'VTP',
        rif: uniqueRif(),
      });
    let line: Organization;
    if (first.status === 201) {
      line = (first.body as OrganizationMembershipSummary).organization;
    } else {
      line = (
        (
          await http()
            .get('/api/v1/admin/independent-lines')
            .set('Authorization', admin.auth)
            .expect(200)
        ).body as IndependentLine[]
      ).find((l) => l.organization.type === 'taxi_line')!.organization;
    }
    // The admin sets up the line's routes (a member of the line, whoever created it).
    await db
      .insert(memberships)
      .values({ organizationId: line.id, userId: admin.user.id, role: 'owner' })
      .onConflictDoNothing();
    const org = `/api/v1/organizations/${line.id}`;

    const stop = async (name: string) =>
      (
        await http()
          .post('/api/v1/admin/stops')
          .set('Authorization', admin.auth)
          .send({
            kind: 'stop',
            name: `${name} ${run}`,
            city: `${name} ${run}`,
            state: 'Delta Amacuro',
          })
          .expect(201)
      ).body as Stop;
    const [a, b] = [await stop('Casacoima'), await stop('Tucupita')];
    const route = (
      await http()
        .post(`${org}/routes`)
        .set('Authorization', admin.auth)
        .send({
          name: `Casacoima – Tucupita ${run}`,
          scope: 'interurban',
          mode: 'car',
          stops: [
            { stopId: a.id, minutesFromOrigin: 0 },
            { stopId: b.id, minutesFromOrigin: 150 },
          ],
        })
        .expect(201)
    ).body as Route;
    await http()
      .put(`${org}/routes/${route.id}/fares`)
      .set('Authorization', admin.auth)
      .send({ fares: [{ fromStopId: a.id, toStopId: b.id, amount: '8.00', currency: 'USD' }] })
      .expect(200);
    const today = new Date(Date.now() - 4 * 3_600_000).toISOString().slice(0, 10);
    const created = (
      await http()
        .post(`${org}/routes/${route.id}/schedules`)
        .set('Authorization', admin.auth)
        .send({
          departureTime: '23:30',
          daysOfWeek: [0, 1, 2, 3, 4, 5, 6],
          validFrom: today,
          serviceClass: 'standard',
          seats: 4,
        })
        .expect(201)
    ).body as Route;
    const scheduleId = created.schedules[0]!.id;
    await http()
      .post(`${org}/routes/${route.id}/status`)
      .set('Authorization', admin.auth)
      .send({ status: 'active' })
      .expect(200);

    // Two independent drivers with their own car and papers, one without a car, a stranger.
    const insured = '2099-12-31';
    const withCar = async () => {
      const driver = await person();
      await db
        .insert(memberships)
        .values({ organizationId: line.id, userId: driver.user.id, role: 'driver' });
      const [car] = await db
        .insert(vehicles)
        .values({
          organizationId: line.id,
          plate: `RC${randomInt(100, 999)}${randomInt(10, 99)}`,
          mode: 'car',
          ownerUserId: driver.user.id,
        })
        .returning({ id: vehicles.id });
      await db
        .insert(vehicleDocuments)
        .values({ vehicleId: car!.id, kind: 'insurance', number: 'RCV-1', expiresOn: insured });
      return driver;
    };
    const [one, two] = [await withCar(), await withCar()];
    const bare = await person();
    await db
      .insert(memberships)
      .values({ organizationId: line.id, userId: bare.user.id, role: 'driver' });
    const stranger = await person();

    const open = async (who: { auth: string }) =>
      (await http().get('/api/v1/me/driving/open').set('Authorization', who.auth).expect(200))
        .body as OpenDeparture[];
    const mine = (list: OpenDeparture[]) =>
      list
        .filter((d) => d.scheduleId === scheduleId)
        .sort((x, y) => x.serviceDate.localeCompare(y.serviceDate));

    expect(await open(stranger)).toEqual([]);
    const seen = mine(await open(one));
    expect(seen.length).toBeGreaterThanOrEqual(2); // 23:30 today (if not past) and the next days
    expect(seen[0]).toMatchObject({
      route: { id: route.id },
      from: { id: a.id },
      to: { id: b.id },
      seats: 4,
      vehicle: { id: expect.any(String) },
    });
    // Without their own car of that kind, a driver sees it but cannot take it.
    expect(mine(await open(bare))[0]!.vehicle).toBeNull();
    const target = { scheduleId, serviceDate: seen[seen.length - 1]!.serviceDate };
    const claim = (who: { auth: string }) =>
      http().post('/api/v1/me/driving/claims').set('Authorization', who.auth).send(target);
    const reason = (res: request.Response) =>
      (res.body as { error: { reason?: string } }).error.reason;
    expect(reason(await claim(bare).expect(409))).toBe('NO_VEHICLE_FOR_ROUTE');
    await claim(stranger).expect(409);

    // Two drivers ask at once: exactly one gets it.
    const [x, y] = await Promise.all([claim(one), claim(two)]);
    const winner = x.status === 201 ? one : two;
    const loser = x.status === 201 ? two : one;
    expect([x.status, y.status].sort()).toEqual([201, 409]);
    // The loser lost the race at the lock, or read the list after the winner and found it closed.
    expect(['DEPARTURE_ALREADY_TAKEN', 'DEPARTURE_NOT_OPEN']).toContain(
      reason(x.status === 201 ? y : x),
    );
    const trips = (
      await http().get('/api/v1/me/driving').set('Authorization', winner.auth).expect(200)
    ).body as DriverTrip[];
    expect(trips.some((t) => t.route.id === route.id && t.serviceDate === target.serviceDate)).toBe(
      true,
    );
    expect(mine(await open(loser)).some((d) => d.serviceDate === target.serviceDate)).toBe(false);
    // Taking it also confirms it, so passengers can book it (ADR-205).
    const [takenRow] = await db
      .select()
      .from(tripsTable)
      .where(
        eq(
          tripsTable.id,
          trips.find((t) => t.route.id === route.id && t.serviceDate === target.serviceDate)!.id,
        ),
      );
    expect(takenRow!.confirmedAt).not.toBeNull();
    expect(reason(await claim(loser).expect(409))).toBe('DEPARTURE_NOT_OPEN');

    // Giving it back frees it for the others; it is not theirs to give back twice.
    const taken = trips.find(
      (t) => t.route.id === route.id && t.serviceDate === target.serviceDate,
    )!;
    await http()
      .delete(`/api/v1/me/driving/claims/${taken.id}`)
      .set('Authorization', loser.auth)
      .expect(404);
    // A ticket holder on the trip: giving it back warns the line's staff (ADR-205).
    const passenger = await person();
    const [booking] = await db
      .insert(bookings)
      .values({
        code: `CL${run}`.toUpperCase(),
        tripId: taken.id,
        userId: passenger.user.id,
        fromStopId: a.id,
        toStopId: b.id,
        status: 'confirmed',
        departsAt: new Date(takenRow!.departsAt),
        arrivesAt: new Date(takenRow!.departsAt),
        fareAmount: '5.00',
        totalAmount: '5.00',
        currency: 'USD',
      })
      .returning({ id: bookings.id });
    await db.insert(bookingPassengers).values({
      bookingId: booking!.id,
      tripId: taken.id,
      seatNumber: '1',
      firstName: 'Pasajero',
      lastName: 'Prueba',
      documentType: 'V',
      documentNumber: '12345678',
    });
    await http()
      .delete(`/api/v1/me/driving/claims/${taken.id}`)
      .set('Authorization', winner.auth)
      .expect(204);
    await app.get(NotificationsService).settled();
    const warned = await db
      .select({ userId: inboxNotices.userId })
      .from(inboxNotices)
      .where(
        and(eq(inboxNotices.kind, 'departure_released'), eq(inboxNotices.referenceId, line.id)),
      );
    expect(warned.map((w) => w.userId)).toContain(admin.user.id);
    expect(warned.map((w) => w.userId)).not.toContain(winner.user.id);
    const [freed] = await db.select().from(tripsTable).where(eq(tripsTable.id, taken.id));
    expect(freed).toMatchObject({ driverUserId: null, confirmedAt: null });
    expect(mine(await open(loser)).some((d) => d.serviceDate === target.serviceDate)).toBe(true);
    await claim(loser).expect(201);

    // --- Scheduled departures (ADR-322): an independent publishes a later day with their own car.
    await db.update(routes).set({ driverDepartures: true }).where(eq(routes.id, route.id));
    const inDays = (n: number) =>
      new Date(Date.now() - 4 * 3_600_000 + n * 86_400_000).toISOString().slice(0, 10);
    const schedule = (who: { auth: string }, serviceDate: string, departureTime = '07:00') =>
      http()
        .post('/api/v1/me/driving/departures')
        .set('Authorization', who.auth)
        .send({ routeId: route.id, departureTime, seats: 3, serviceDate });
    const own = (await schedule(winner, inDays(5)).expect(201)).body as DriverTrip;
    expect(own).toMatchObject({ serviceDate: inDays(5), ownDeparture: true });
    // Passengers can book it at once, and it is theirs in the driver's list.
    const [ownRow] = await db.select().from(tripsTable).where(eq(tripsTable.id, own.id));
    expect(ownRow!.confirmedAt).not.toBeNull();
    // Beyond the window, without a car of their own, or on top of their own departure: refused.
    await schedule(winner, inDays(40)).expect(400);
    expect(reason(await schedule(bare, inDays(6)).expect(409))).toBe('NO_VEHICLE_FOR_ROUTE');
    await schedule(winner, inDays(5)).expect(409);
    // A refusal leaves no half-made schedule behind.
    const published = async () =>
      (
        await db
          .select({ id: schedulesTable.id })
          .from(schedulesTable)
          .where(eq(schedulesTable.publishedByUserId, winner.user.id))
      ).length;
    expect(await published()).toBe(1);
    // At most five open at once.
    for (const n of [6, 7, 8, 9]) await schedule(winner, inDays(n)).expect(201);
    expect(reason(await schedule(winner, inDays(10)).expect(409))).toBe(
      'SCHEDULED_DEPARTURE_LIMIT',
    );
    // Only its publisher cancels it, before it leaves; passengers are told through the usual flow.
    await http()
      .delete(`/api/v1/me/driving/departures/${own.id}`)
      .set('Authorization', loser.auth)
      .expect(404);
    await http()
      .delete(`/api/v1/me/driving/departures/${own.id}`)
      .set('Authorization', winner.auth)
      .expect(204);
    const [cancelled] = await db.select().from(tripsTable).where(eq(tripsTable.id, own.id));
    expect(cancelled!.status).toBe('cancelled');
    await schedule(winner, inDays(10)).expect(201);
  });
});
