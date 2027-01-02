import { randomInt, randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import {
  presetLayout,
  type AuthResponse,
  type DispatchBoard,
  type DispatchDeparture,
  type DispatchHistoryEntry,
  type DriverExpense,
  type ConnectionAlternatives,
  type ExpenseTrip,
  type FareSuggestionReport,
  type ProfitabilityReport,
  type DayClose,
  type UnitProfitabilityReport,
  type SharedExpenseRef,
  type VehicleExpense,
  type DriverManifest,
  type DriverSummary,
  type DriverTrip,
  type FleetVehicle,
  type OrganizationMembershipSummary,
  type OtpChallengeResponse,
  type PunctualityReport,
  type ReceivedInvitation,
  type Route,
  type BookingFollowLink,
  type PublicFollow,
  type RouteLive,
  type SeatLayout,
  type Stop,
  type TripSummary,
  type VehicleAvailabilityEntry,
  type VehicleBalance,
  type DriverVehicleAccount,
  type MovePassengersResult,
  type Booking,
  addDaysIso,
} from '@vtp/shared-types';
import { and, eq, sql } from 'drizzle-orm';
import request from 'supertest';
import { DatabaseService } from '../src/database/database.service.js';
import {
  bookings,
  tripDeviations,
  trips as tripsTable,
} from '../src/modules/bookings/bookings.schema.js';
import { routeGeometries, stops } from '../src/modules/network/network.schema.js';
import { vehicles } from '../src/modules/fleet/fleet.schema.js';
import { inboxNotices, notifications } from '../src/modules/notifications/notifications.schema.js';
import { NotificationsService } from '../src/modules/notifications/notifications.service.js';
import { ExpenseDuplicatesDigestService } from '../src/modules/fleet/expense-duplicates-digest.service.js';
import { DriverBalanceDigestService } from '../src/modules/reports/driver-balance-digest.service.js';
import { ProfitabilityDigestService } from '../src/modules/reports/profitability-digest.service.js';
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

describe.runIf(expectDatabase)('Dispatch (e2e)', () => {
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

  const signIn = async (email = `dispatch-e2e-${randomUUID()}@example.com`) => {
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
    'manages vehicles and assigns them and drivers to departures without overlaps',
    { timeout: 30_000 },
    async () => {
      // --- Setup: an approved bus company with a 10-hour route and three daily departures.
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
      const [caracas, maracaibo] = [await stop('Caracas'), await stop('Maracaibo')];
      const owner = await signIn();
      const { organization } = (
        await http()
          .post('/api/v1/organizations')
          .set('Authorization', owner.auth)
          .send({
            type: 'bus_company',
            legalName: `Despacho ${run}`,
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
      const layout = async (preset: 'sleeper_2_1' | 'coach_2_2') =>
        (
          await http()
            .post(`${org}/seat-layouts`)
            .set('Authorization', owner.auth)
            .send(presetLayout(preset))
            .expect(201)
        ).body as SeatLayout;
      const [sleeper, coach] = [await layout('sleeper_2_1'), await layout('coach_2_2')];
      const route = (
        await http()
          .post(`${org}/routes`)
          .set('Authorization', owner.auth)
          .send({
            name: 'Caracas – Maracaibo',
            stops: [
              { stopId: caracas.id, minutesFromOrigin: 0 },
              { stopId: maracaibo.id, minutesFromOrigin: 600 },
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
            { fromStopId: caracas.id, toStopId: maracaibo.id, amount: '25', currency: 'USD' },
          ],
        })
        .expect(200);
      const today = todayInVenezuela();
      for (const departureTime of ['08:00', '14:00', '20:00']) {
        await http()
          .post(`${routeUrl}/schedules`)
          .set('Authorization', owner.auth)
          .send({
            departureTime,
            daysOfWeek: [0, 1, 2, 3, 4, 5, 6],
            validFrom: today,
            serviceClass: 'executive',
            // The morning service promises water and Wi-Fi; the board carries it (ADR-284).
            ...(departureTime === '08:00' ? { amenities: ['wifi', 'water'] } : {}),
            seatLayoutId: sleeper.id,
          })
          .expect(201);
      }
      await http()
        .post(`${routeUrl}/status`)
        .set('Authorization', owner.auth)
        .send({ status: 'active' })
        .expect(200);

      // --- Staff.
      const addMember = async (role: string) => {
        const email = `dispatch-member-${randomUUID()}@example.com`;
        await http()
          .post(`${org}/invitations`)
          .set('Authorization', owner.auth)
          .send({ contactKind: 'email', destination: email, role })
          .expect(201);
        const member = await signIn(email);
        const [received] = (
          await http().get('/api/v1/me/invitations').set('Authorization', member.auth).expect(200)
        ).body as ReceivedInvitation[];
        await http()
          .post(`/api/v1/me/invitations/${received!.id}/accept`)
          .set('Authorization', member.auth)
          .expect(204);
        return member;
      };
      const [driver, dispatcher, agent] = [
        await addMember('driver'),
        await addMember('dispatcher'),
        await addMember('ticket_agent'),
      ];

      // --- Vehicles.
      const addVehicle = (auth: string, body: object) =>
        http().post(`${org}/vehicles`).set('Authorization', auth).send(body);
      await addVehicle(owner.auth, { plate: 'A1' }).expect(400);
      await addVehicle(dispatcher.auth, { plate: 'AB123CD' }).expect(403);
      // A permission set on a whole controller applies to every route of it: members whose role
      // lacks it are refused (the finances need finance.view; cash sales need trips.drive).
      for (const member of [driver, dispatcher, agent]) {
        for (const path of ['settlement', 'settlement/entries', 'payouts']) {
          await http().get(`${org}/${path}`).set('Authorization', member.auth).expect(403);
        }
      }
      await http().get(`${org}/settlement`).set('Authorization', owner.auth).expect(200);
      await http().post(`${org}/cash-sales`).set('Authorization', agent.auth).send({}).expect(403);
      await http().get(`${org}/cash-sales/mine`).set('Authorization', dispatcher.auth).expect(403);
      const bus = (
        await addVehicle(owner.auth, {
          plate: ' ab-123 cd ',
          label: 'Unidad 12',
          seatLayoutId: sleeper.id,
        }).expect(201)
      ).body as FleetVehicle;
      expect(bus).toMatchObject({
        plate: 'AB123CD',
        label: 'Unidad 12',
        mode: 'bus',
        seatLayout: { id: sleeper.id, capacity: 30 },
        active: true,
      });
      expect(
        (await addVehicle(owner.auth, { plate: 'AB123CD' }).expect(409)).body.error.message,
      ).toMatch(/plate/);
      const coachBus = (
        await addVehicle(owner.auth, { plate: 'XY987ZW', seatLayoutId: coach.id }).expect(201)
      ).body as FleetVehicle;
      const spare = (await addVehicle(owner.auth, { plate: 'SP001AA' }).expect(201))
        .body as FleetVehicle;
      // Keep the other test vehicles valid so their intended layout/mode/busy errors take priority.
      for (const vehicleId of [coachBus.id, spare.id]) {
        await http()
          .put(`${org}/vehicles/${vehicleId}/documents/insurance`)
          .set('Authorization', owner.auth)
          .send({ number: `RCV-${vehicleId.slice(0, 8)}`, expiresOn: addDays(today, 30) })
          .expect(200);
      }
      await addVehicle(owner.auth, { plate: 'ZZ111ZZ', seatLayoutId: randomUUID() }).expect(404);
      // A bus company only runs buses (ADR-028).
      expect(
        (await addVehicle(owner.auth, { plate: 'MT123AB', mode: 'motorcycle' }).expect(409)).body
          .error.reason,
      ).toBe('TRANSPORT_MODE_NOT_ALLOWED');
      const listed = (
        await http().get(`${org}/vehicles`).set('Authorization', agent.auth).expect(200)
      ).body as FleetVehicle[];
      expect(listed.map((v) => v.plate)).toEqual(['AB123CD', 'SP001AA', 'XY987ZW']);

      // --- The board lists every departure of the day, booked or not.
      const date = addDays(today, 1);
      await http()
        .get(`${org}/dispatch`)
        .query({ date })
        .set('Authorization', agent.auth)
        .expect(403);
      await http()
        .get(`${org}/dispatch`)
        .query({ date: addDays(today, 400) })
        .set('Authorization', dispatcher.auth)
        .expect(400);
      const board = (
        await http()
          .get(`${org}/dispatch`)
          .query({ date })
          .set('Authorization', dispatcher.auth)
          .expect(200)
      ).body as DispatchBoard;
      expect(board.departures.map((d) => [d.departsAt, d.arrivesAt, d.tripId])).toEqual([
        [`${date}T08:00:00-04:00`, `${date}T18:00:00-04:00`, null],
        [`${date}T14:00:00-04:00`, `${addDays(date, 1)}T00:00:00-04:00`, null],
        [`${date}T20:00:00-04:00`, `${addDays(date, 1)}T06:00:00-04:00`, null],
      ]);
      expect(board.departures.map((d) => d.amenities)).toEqual([['wifi', 'water'], [], []]);
      expect(board.vehicles.map((v) => v.plate)).toEqual(['AB123CD', 'SP001AA', 'XY987ZW']);
      expect(board.drivers.map((d) => d.userId).sort()).toEqual(
        [owner.user.id, driver.user.id].sort(),
      );
      const [morning, afternoon, night] = board.departures as [
        DispatchDeparture,
        DispatchDeparture,
        DispatchDeparture,
      ];

      // --- Assignments.
      const assign = (
        departure: DispatchDeparture,
        vehicleId: string | null,
        driverUserId: string | null,
      ) =>
        http().put(`${org}/dispatch/assignment`).set('Authorization', dispatcher.auth).send({
          scheduleId: departure.scheduleId,
          serviceDate: departure.serviceDate,
          vehicleId,
          driverUserId,
        });
      // The driver's transport app is registered for push (console delivery in tests).
      await http()
        .post('/api/v1/me/push-devices')
        .set('Authorization', driver.auth)
        .send({
          token: `ExponentPushToken[driver${randomUUID().slice(0, 8)}]`,
          app: 'transport',
          platform: 'android',
          locale: 'es',
        })
        .expect(204);
      await http()
        .put(`${org}/vehicles/${bus.id}/documents/insurance`)
        .set('Authorization', owner.auth)
        .send({ number: 'RCV-INICIAL', expiresOn: addDays(today, 30) })
        .expect(200);
      const assigned = (await assign(morning, bus.id, driver.user.id).expect(200))
        .body as DispatchDeparture;
      expect(assigned.operationalStatus).toBe('pending');
      const anaBeforeConfirmation = await signIn();
      const rejected = await http()
        .post('/api/v1/bookings')
        .set('Authorization', anaBeforeConfirmation.auth)
        .send({
          scheduleId: morning.scheduleId,
          serviceDate: date,
          fromStopId: caracas.id,
          toStopId: maracaibo.id,
          passengers: [passenger('2')],
        })
        .expect(409);
      expect(rejected.body.error.reason).toBe('DEPARTURE_NOT_CONFIRMED');
      const confirmed = (
        await http()
          .post(`${org}/dispatch/confirm`)
          .set('Authorization', dispatcher.auth)
          .send({ scheduleId: morning.scheduleId, serviceDate: date })
          .expect(200)
      ).body as DispatchDeparture;
      expect(confirmed).toMatchObject({
        operationalStatus: 'confirmed',
        confirmedAt: expect.any(String),
      });
      // The departure's history: who assigned and confirmed, newest first.
      const tripHistory = (
        await http()
          .get(`${org}/dispatch/history`)
          .query({ tripId: assigned.tripId })
          .set('Authorization', dispatcher.auth)
          .expect(200)
      ).body as DispatchHistoryEntry[];
      expect(tripHistory.map((h) => h.action)).toEqual([
        'trip.operationally_confirmed',
        'trip.assigned',
      ]);
      expect(tripHistory[1]).toMatchObject({ vehicle: expect.stringContaining('AB123CD') });
      expect(tripHistory[1]!.driver).not.toBeNull();
      expect(tripHistory[1]!.actor).not.toBeNull();
      // Another organization's dispatcher cannot read it.
      await http()
        .get(`${org}/dispatch/history`)
        .query({ tripId: randomUUID() })
        .set('Authorization', dispatcher.auth)
        .expect(404);
      await app.get(NotificationsService).settled();
      expect(
        await db
          .select({ kind: notifications.kind, reference: notifications.reference })
          .from(notifications)
          .where(eq(notifications.userId, driver.user.id)),
      ).toEqual([{ kind: 'trip_assigned', reference: assigned.tripId }]);
      expect(assigned).toMatchObject({
        tripId: expect.any(String),
        vehicle: { id: bus.id, plate: 'AB123CD', label: 'Unidad 12' },
        driver: { userId: driver.user.id },
        soldSeats: 0,
      });
      // --- Costs the driver shares with the organization (ADR-199): private until they choose.
      const expenses = '/api/v1/me/expenses';
      const spend = (auth: string, body: object) =>
        http().post(expenses).set('Authorization', auth).send(body);
      const myTrips = (
        await http().get(`${expenses}/trips`).set('Authorization', driver.auth).expect(200)
      ).body as ExpenseTrip[];
      expect(myTrips.map((t) => t.id)).toEqual([assigned.tripId]);
      const fuel = { kind: 'fuel', amount: '12.50', currency: 'USD', tripId: assigned.tripId };
      // Someone else's departure, or sharing without a departure, is refused.
      await spend(owner.auth, fuel).expect(400);
      await spend(driver.auth, {
        kind: 'fuel',
        amount: '5',
        currency: 'USD',
        shareWithOrganization: true,
      }).expect(400);
      const shared = (
        await spend(driver.auth, { ...fuel, shareWithOrganization: true }).expect(201)
      ).body as DriverExpense;
      expect(shared).toMatchObject({ sharedWithOrganization: true, trip: { id: assigned.tripId } });
      await spend(driver.auth, {
        kind: 'food',
        amount: '4',
        currency: 'USD',
        tripId: assigned.tripId,
      }).expect(201);
      const profitability = (auth = owner.auth) =>
        http()
          .get(`${org}/reports/profitability`)
          .query({ from: today, to: addDays(today, 2) })
          .set('Authorization', auth);
      // The company sees only the shared cost, not the private meal; no earnings yet: a loss.
      const seen = (await profitability().expect(200)).body as ProfitabilityReport;
      expect(seen.withCosts).toBe(1);
      expect(seen.trips).toHaveLength(1);
      expect(seen.trips[0]).toMatchObject({
        tripId: assigned.tripId,
        sharedCosts: [{ currency: 'USD', amount: '12.50' }],
        net: [{ currency: 'USD', amount: '-12.50' }],
        atLoss: true,
      });
      // Kilometers on the route (ADR-200): validated, shown, and one shared departure is too
      // little to suggest a fare.
      await http()
        .patch(routeUrl)
        .set('Authorization', owner.auth)
        .send({ distanceKm: '0' })
        .expect(400);
      expect(
        (
          await http()
            .patch(routeUrl)
            .set('Authorization', owner.auth)
            .send({ distanceKm: '410.5' })
            .expect(200)
        ).body,
      ).toMatchObject({ distanceKm: '410.5' });
      const suggestions = (
        await http()
          .get(`${org}/reports/fare-suggestions`)
          .set('Authorization', owner.auth)
          .expect(200)
      ).body as FareSuggestionReport;
      expect(suggestions).toMatchObject({ tripsWithCosts: 1, suggestions: [] });
      await http()
        .get(`${org}/reports/fare-suggestions`)
        .set('Authorization', dispatcher.auth)
        .expect(403);
      // The weekly note: the week after this departure's week, told once to the owner.
      const digestOn = new Date(
        `${addDays(date, 7 - ((new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7))}T12:00:00-04:00`,
      );
      const digests = app.get(ProfitabilityDigestService);
      expect(await digests.run(digestOn)).toBe(1);
      expect(await digests.run(digestOn)).toBe(0);
      await app.get(NotificationsService).settled();
      expect(
        await db
          .select({ kind: inboxNotices.kind })
          .from(inboxNotices)
          .where(eq(inboxNotices.userId, owner.user.id)),
      ).toContainEqual({ kind: 'profitability_weekly' });
      // Staff without finance access do not see it; hiding the cost removes it again.
      await profitability(dispatcher.auth).expect(403);
      await http()
        .put(`${expenses}/${shared.id}/sharing`)
        .set('Authorization', driver.auth)
        .send({ shared: false })
        .expect(200);
      expect(((await profitability().expect(200)).body as ProfitabilityReport).trips).toEqual([]);
      await http()
        .put(`${expenses}/${shared.id}/sharing`)
        .set('Authorization', owner.auth)
        .send({ shared: true })
        .expect(404);

      // --- What the company writes for one of its vehicles (ADR-290), counted per unit.
      const unitCosts = `${org}/vehicles/${bus.id}/expenses`;
      const unitReport = (auth = owner.auth) =>
        http()
          .get(`${org}/reports/unit-profitability`)
          .query({ from: today, to: addDays(today, 2) })
          .set('Authorization', auth);
      const toll = { kind: 'toll', amount: '20.00', currency: 'USD', spentOn: today };
      const write = (auth: string, body: object, url = unitCosts) =>
        http().post(url).set('Authorization', auth).send(body);
      await write(dispatcher.auth, toll).expect(403);
      await write(owner.auth, { ...toll, spentOn: addDays(today, 3) }).expect(400);
      await write(owner.auth, { ...toll, amount: '0' }).expect(400);
      await write(owner.auth, toll, `${org}/vehicles/${randomUUID()}/expenses`).expect(404);
      const written = (await write(owner.auth, toll).expect(201)).body as VehicleExpense;
      expect(written).toMatchObject({ kind: 'toll', amount: '20.00', vehicleId: bus.id });
      const unitList = (await http().get(unitCosts).set('Authorization', owner.auth).expect(200))
        .body as VehicleExpense[];
      expect(unitList.map((e) => e.id)).toEqual([written.id]);
      await http().get(unitCosts).set('Authorization', dispatcher.auth).expect(403);
      const unit = (await unitReport().expect(200)).body as UnitProfitabilityReport;
      expect(unit.withCosts).toBe(1);
      expect(unit.units[0]).toMatchObject({
        vehicleId: bus.id,
        plate: 'AB123CD',
        companyCosts: [{ currency: 'USD', amount: '20.00' }],
        sharedCosts: [],
        net: [{ currency: 'USD', amount: '-20.00' }],
        atLoss: true,
      });
      // The driver shares the fuel again: both costs count on the unit.
      await http()
        .put(`${expenses}/${shared.id}/sharing`)
        .set('Authorization', driver.auth)
        .send({ shared: true })
        .expect(200);
      expect(
        ((await unitReport().expect(200)).body as UnitProfitabilityReport).units[0],
      ).toMatchObject({
        sharedCosts: [{ currency: 'USD', amount: '12.50' }],
        net: [{ currency: 'USD', amount: '-32.50' }],
      });
      await unitReport(dispatcher.auth).expect(403);
      // The day's close, vehicle by vehicle (ADR-318): the trip with its shared cost, and the
      // company's cost on the day it was written.
      const dayClose = (day: string, auth = owner.auth) =>
        http().get(`${org}/reports/day-close`).query({ date: day }).set('Authorization', auth);
      const tripDay = (await dayClose(date).expect(200)).body as DayClose;
      const busDay = tripDay.units.find((u) => u.vehicleId === bus.id)!;
      expect(busDay.trips).toHaveLength(1);
      expect(busDay).toMatchObject({
        closedTrips: 0,
        sharedCosts: [{ currency: 'USD', amount: '12.50' }],
      });
      const costDay = (await dayClose(today).expect(200)).body as DayClose;
      expect(costDay.units.find((u) => u.vehicleId === bus.id)?.companyCosts).toEqual([
        { currency: 'USD', amount: '20.00' },
      ]);
      await dayClose(date, dispatcher.auth).expect(403);

      // --- The owner/driver rule (ADR-327): money, so only finance sets it; it shares the net.
      const splitUrl = `${org}/vehicles/${bus.id}/split-rule`;
      const noRule = await http().get(splitUrl).set('Authorization', owner.auth).expect(200);
      expect(noRule.body).toEqual({});
      await http()
        .put(splitUrl)
        .set('Authorization', dispatcher.auth)
        .send({ mode: 'percent', ownerPercent: '60' })
        .expect(403);
      for (const bad of [
        { mode: 'percent', ownerPercent: '101' },
        { mode: 'percent' },
        { mode: 'quota', quotaAmount: '0', quotaCurrency: 'USD' },
        { mode: 'quota', quotaAmount: '15.00' },
        { mode: 'other' },
      ]) {
        await http().put(splitUrl).set('Authorization', owner.auth).send(bad).expect(400);
      }
      await http()
        .put(splitUrl)
        .set('Authorization', owner.auth)
        .send({ mode: 'percent', ownerPercent: '60' })
        .expect(200);
      // The day closed at -12.50: a loss stays with the owner.
      const percentDay = (await dayClose(date).expect(200)).body as DayClose;
      expect(percentDay.units.find((u) => u.vehicleId === bus.id)?.split).toMatchObject({
        rule: { mode: 'percent', ownerPercent: '60.00', quotaAmount: null },
        owner: [{ currency: 'USD', amount: '-12.50' }],
        driver: [],
      });
      // A daily quota replaces it: the owner gets it on a day the vehicle ran.
      await http()
        .put(splitUrl)
        .set('Authorization', owner.auth)
        .send({ mode: 'quota', quotaAmount: '15', quotaCurrency: 'USD' })
        .expect(200);
      const quota = (await dayClose(date).expect(200)).body as DayClose;
      expect(quota.units.find((u) => u.vehicleId === bus.id)?.split).toMatchObject({
        rule: { mode: 'quota', ownerPercent: null, quotaAmount: '15.00', quotaCurrency: 'USD' },
        owner: [{ currency: 'USD', amount: '15.00' }],
        driver: [{ currency: 'USD', amount: '-27.50' }],
      });
      // --- Advances ("vales", ADR-328): they come off the driver's share, not off the net.
      const advancesUrl = `${org}/vehicles/${bus.id}/driver-advances`;
      await http()
        .post(advancesUrl)
        .set('Authorization', dispatcher.auth)
        .send({ amount: '10', currency: 'USD', givenOn: today })
        .expect(403);
      for (const bad of [
        { amount: '0', currency: 'USD', givenOn: today },
        { amount: '10', currency: 'USD', givenOn: '2999-01-01' },
        { amount: '10', givenOn: today },
      ]) {
        await http().post(advancesUrl).set('Authorization', owner.auth).send(bad).expect(400);
      }
      const advance = (
        await http()
          .post(advancesUrl)
          .set('Authorization', owner.auth)
          .send({ amount: '10', currency: 'USD', givenOn: today, driverName: 'Pedro' })
          .expect(201)
      ).body as { id: string };
      expect((await http().get(advancesUrl).set('Authorization', owner.auth)).body).toHaveLength(1);
      const advanced = (await dayClose(today).expect(200)).body as DayClose;
      const advancedBus = advanced.units.find((u) => u.vehicleId === bus.id)!;
      expect(advancedBus.advances).toEqual([{ currency: 'USD', amount: '10.00' }]);
      // No trips that day: the company's cost of 20.00 is the whole net, and no quota is due.
      expect(advancedBus.net).toEqual([{ currency: 'USD', amount: '-20.00' }]);
      expect(advancedBus.split?.driverBalance).toEqual([{ currency: 'USD', amount: '-30.00' }]);
      await http()
        .delete(`${advancesUrl}/${advance.id}`)
        .set('Authorization', dispatcher.auth)
        .expect(403);
      await http()
        .delete(`${advancesUrl}/${advance.id}`)
        .set('Authorization', owner.auth)
        .expect(204);
      await http()
        .delete(`${advancesUrl}/${advance.id}`)
        .set('Authorization', owner.auth)
        .expect(404);
      // --- The account carries to the next day until it is squared up (ADR-331).
      const settleUrl = `${org}/vehicles/${bus.id}/balance-settlements`;
      const nextDay = (await dayClose(addDaysIso(date, 1)).expect(200)).body as DayClose;
      // Today (no trips: the company's 20.00 cost falls on the driver) and the trip day (-27.50) carry.
      const dayAfter = nextDay.units.find((u) => u.vehicleId === bus.id)!;
      expect(dayAfter.split?.carried).toEqual([{ currency: 'USD', amount: '-47.50' }]);
      // One vehicle's account as of today, without closing the whole company's day (ADR-333).
      const balanceUrl = (id: string) => `${org}/reports/vehicle-balance/${id}`;
      const mine = (
        await http().get(balanceUrl(bus.id)).set('Authorization', owner.auth).expect(200)
      ).body as VehicleBalance;
      expect(mine.date).toBe(today);
      // Today's own balance (no trips: the 20.00 cost) is the whole account: the trip day is ahead.
      expect(mine.split).toMatchObject({
        carried: [],
        accumulated: [{ currency: 'USD', amount: '-20.00' }],
      });
      // --- The driver sees the account of the vehicles they drove lately, nobody else's (ADR-340).
      const accountsOf = async (auth: string) =>
        (await http().get('/api/v1/me/vehicle-accounts').set('Authorization', auth).expect(200))
          .body as DriverVehicleAccount[];
      const driverAccounts = await accountsOf(driver.auth);
      expect(driverAccounts.find((a) => a.vehicleId === bus.id)).toMatchObject({
        plate: bus.plate,
        accumulated: [{ currency: 'USD', amount: '-20.00' }],
        rule: { mode: 'quota' },
      });
      expect(await accountsOf(dispatcher.auth)).toEqual([]);
      // A vale tied to the driver's account shows up in their app, and only a recent driver can
      // be picked (ADR-341).
      const advancesOf = `${org}/vehicles/${bus.id}/driver-advances`;
      expect(
        (await http().get(`${advancesOf}/drivers`).set('Authorization', owner.auth).expect(200))
          .body,
      ).toEqual(expect.arrayContaining([expect.objectContaining({ userId: driver.user.id })]));
      await http()
        .post(advancesOf)
        .set('Authorization', owner.auth)
        .send({ amount: '5', currency: 'USD', givenOn: today, driverUserId: dispatcher.user.id })
        .expect(400);
      const tied = (
        await http()
          .post(advancesOf)
          .set('Authorization', owner.auth)
          .send({ amount: '5', currency: 'USD', givenOn: today, driverUserId: driver.user.id })
          .expect(201)
      ).body as { id: string; driverUserId: string };
      expect(tied.driverUserId).toBe(driver.user.id);
      expect(
        (await accountsOf(driver.auth)).find((a) => a.vehicleId === bus.id)?.myAdvances,
      ).toEqual([expect.objectContaining({ id: tied.id, amount: '5.00', currency: 'USD' })]);
      expect((await accountsOf(dispatcher.auth)).length).toBe(0);
      await http().delete(`${advancesOf}/${tied.id}`).set('Authorization', owner.auth).expect(204);
      // --- The weekly note to who runs the money about a driver in the red (ADR-339).
      const balanceNotices = async () => {
        await app.get(NotificationsService).settled();
        return (
          await db
            .select({ id: inboxNotices.id })
            .from(inboxNotices)
            .where(
              and(
                eq(inboxNotices.userId, owner.user.id),
                eq(inboxNotices.kind, 'driver_balance_owed'),
              ),
            )
        ).length;
      };
      const balanceNote = app.get(DriverBalanceDigestService);
      // Not before 8:00 in Venezuela, and then once for the week.
      expect(await balanceNote.run(new Date(`${today}T07:00:00-04:00`))).toBe(0);
      expect(await balanceNote.run(new Date(`${today}T12:00:00-04:00`))).toBeGreaterThanOrEqual(1);
      expect(await balanceNote.run(new Date(`${today}T13:00:00-04:00`))).toBe(0);
      expect(await balanceNotices()).toBe(1);
      await http().get(balanceUrl(bus.id)).set('Authorization', dispatcher.auth).expect(403);
      await http().get(balanceUrl(randomUUID())).set('Authorization', owner.auth).expect(404);
      await http()
        .post(settleUrl)
        .set('Authorization', dispatcher.auth)
        .send({ throughDay: date })
        .expect(403);
      await http()
        .post(settleUrl)
        .set('Authorization', owner.auth)
        .send({ throughDay: 'yesterday' })
        .expect(400);
      const settled = (
        await http()
          .post(settleUrl)
          .set('Authorization', owner.auth)
          .send({ throughDay: date })
          .expect(201)
      ).body as { id: string };
      const clean = (await dayClose(date).expect(200)).body as DayClose;
      // Squared up through that day: nothing carried into it, and the next day shows nothing.
      expect(
        ((await dayClose(addDaysIso(date, 1)).expect(200)).body as DayClose).units.find(
          (u) => u.vehicleId === bus.id,
        ),
      ).toBeUndefined();
      expect(clean.units.find((u) => u.vehicleId === bus.id)?.split).toMatchObject({
        carried: [],
        settledThrough: date,
        settlementId: settled.id,
      });
      await http()
        .delete(`${settleUrl}/${settled.id}`)
        .set('Authorization', owner.auth)
        .expect(204);
      await http()
        .delete(`${settleUrl}/${settled.id}`)
        .set('Authorization', owner.auth)
        .expect(404);
      await http().delete(splitUrl).set('Authorization', dispatcher.auth).expect(403);
      await http().delete(splitUrl).set('Authorization', owner.auth).expect(204);
      expect(
        ((await dayClose(date).expect(200)).body as DayClose).units.find(
          (u) => u.vehicleId === bus.id,
        )?.split,
      ).toBeNull();
      await http()
        .delete(`${unitCosts}/${written.id}`)
        .set('Authorization', dispatcher.auth)
        .expect(403);
      await http()
        .delete(`${unitCosts}/${written.id}`)
        .set('Authorization', owner.auth)
        .expect(204);
      await http()
        .delete(`${unitCosts}/${written.id}`)
        .set('Authorization', owner.auth)
        .expect(404);
      expect(
        ((await unitReport().expect(200)).body as UnitProfitabilityReport).units[0],
      ).toMatchObject({ companyCosts: [], net: [{ currency: 'USD', amount: '-12.50' }] });

      // --- The same money written twice (ADR-293): the company's fuel repeats the one the driver
      // shared; linking them counts it once.
      const sharedFree = async () =>
        (await http().get(`${unitCosts}/shared`).set('Authorization', owner.auth).expect(200))
          .body as SharedExpenseRef[];
      expect((await sharedFree()).map((r) => r.id)).toEqual([shared.id]);
      await http().get(`${unitCosts}/shared`).set('Authorization', dispatcher.auth).expect(403);
      const repeated = (
        await write(owner.auth, {
          kind: 'fuel',
          amount: '13.00',
          currency: 'USD',
          spentOn: today,
        }).expect(201)
      ).body as VehicleExpense;
      // A different kind or a far amount does not look like it; the list says which look alike.
      const other = (await write(owner.auth, { ...toll, amount: '12.50' }).expect(201))
        .body as VehicleExpense;
      const costsList = async () =>
        (await http().get(unitCosts).set('Authorization', owner.auth).expect(200))
          .body as VehicleExpense[];
      const looked = await costsList();
      expect(looked.find((e) => e.id === repeated.id)?.possibleMatches.map((r) => r.id)).toEqual([
        shared.id,
      ]);
      expect(looked.find((e) => e.id === other.id)?.possibleMatches).toEqual([]);
      await http().delete(`${unitCosts}/${other.id}`).set('Authorization', owner.auth).expect(204);
      const twice = (await unitReport().expect(200)).body as UnitProfitabilityReport;
      expect(twice).toMatchObject({ possibleDuplicates: 1 });
      expect(twice.units[0]).toMatchObject({
        companyCosts: [{ currency: 'USD', amount: '13.00' }],
        sharedCosts: [{ currency: 'USD', amount: '12.50' }],
        net: [{ currency: 'USD', amount: '-25.50' }],
        linkedExpenses: 0,
        possibleDuplicates: 1,
      });
      const cover = (
        auth: string,
        expenseId: string,
        driverExpenseId: string | null,
        extra: object = {},
      ) =>
        http()
          .put(`${unitCosts}/${expenseId}/covers`)
          .set('Authorization', auth)
          .send({ driverExpenseId, ...extra });
      await cover(dispatcher.auth, repeated.id, shared.id).expect(403);
      await cover(owner.auth, repeated.id, randomUUID()).expect(400);
      await cover(owner.auth, randomUUID(), shared.id).expect(404);
      await cover(owner.auth, repeated.id, 'not-a-uuid').expect(400);
      // The amounts differ (13.00 vs 12.50): linking needs the reason (ADR-336).
      const noNote = await cover(owner.auth, repeated.id, shared.id).expect(400);
      expect((noNote.body as { error: { reason?: string } }).error.reason).toBe(
        'EXPENSE_COVER_NOTE_REQUIRED',
      );
      await cover(owner.auth, repeated.id, shared.id, { coverNote: 'ab' }).expect(400);
      const linked = (
        await cover(owner.auth, repeated.id, shared.id, { coverNote: 'Incluye propina' }).expect(
          200,
        )
      ).body as VehicleExpense;
      expect(linked.covers).toMatchObject({ id: shared.id, kind: 'fuel', amount: '12.50' });
      expect(linked).toMatchObject({
        coverNote: 'Incluye propina',
        coverDifference: '0.50',
        coverAuto: false,
      });
      // One company cost per shared cost.
      await write(owner.auth, {
        kind: 'fuel',
        amount: '13.00',
        currency: 'USD',
        spentOn: today,
        coversDriverExpenseId: shared.id,
      }).expect(400);
      expect(await sharedFree()).toEqual([]);
      const once = (await unitReport().expect(200)).body as UnitProfitabilityReport;
      expect(once.possibleDuplicates).toBe(0);
      expect(once.units[0]).toMatchObject({
        sharedCosts: [],
        net: [{ currency: 'USD', amount: '-13.00' }],
        linkedExpenses: 1,
        possibleDuplicates: 0,
      });
      expect(
        (
          (await http().get(unitCosts).set('Authorization', owner.auth).expect(200))
            .body as VehicleExpense[]
        ).find((e) => e.id === repeated.id),
      ).toMatchObject({ covers: { id: shared.id }, possibleMatches: [] });
      // Removing the link counts both again; writing it already linked counts it once.
      await cover(owner.auth, repeated.id, null).expect(200);
      expect(
        ((await unitReport().expect(200)).body as UnitProfitabilityReport).units[0],
      ).toMatchObject({ net: [{ currency: 'USD', amount: '-25.50' }], possibleDuplicates: 1 });
      await http()
        .delete(`${unitCosts}/${repeated.id}`)
        .set('Authorization', owner.auth)
        .expect(204);
      const born = (
        await write(owner.auth, {
          kind: 'fuel',
          amount: '12.50',
          currency: 'USD',
          spentOn: today,
          coversDriverExpenseId: shared.id,
        }).expect(201)
      ).body as VehicleExpense;
      expect(born.covers?.id).toBe(shared.id);
      expect(
        ((await unitReport().expect(200)).body as UnitProfitabilityReport).units[0],
      ).toMatchObject({ net: [{ currency: 'USD', amount: '-12.50' }], linkedExpenses: 1 });
      expect(born).toMatchObject({ coverNote: null, coverDifference: null, coverAuto: false });
      // Deleting the company cost frees the shared one again.
      await http().delete(`${unitCosts}/${born.id}`).set('Authorization', owner.auth).expect(204);
      expect((await sharedFree()).map((r) => r.id)).toEqual([shared.id]);

      // --- Reinforcing the limits (ADR-336).
      const costOf = async (id: string) => (await costsList()).find((e) => e.id === id)!;
      const duplicateNotices = async () =>
        (
          await db
            .select({ id: inboxNotices.id })
            .from(inboxNotices)
            .where(
              and(
                eq(inboxNotices.userId, owner.user.id),
                eq(inboxNotices.kind, 'expense_duplicate'),
              ),
            )
        ).length;
      const driverSharing = (value: boolean) =>
        http()
          .put(`${expenses}/${shared.id}/sharing`)
          .set('Authorization', driver.auth)
          .send({ shared: value })
          .expect(200);
      const settle = () => app.get(NotificationsService).settled();
      const fuelToday = { kind: 'fuel', amount: '12.50', currency: 'USD', spentOn: today };
      // Writing an identical cost with no decision links it on its own; saying it is another cost
      // does not, and then it is never suggested.
      const auto = (await write(owner.auth, fuelToday).expect(201)).body as VehicleExpense;
      expect(auto).toMatchObject({ covers: { id: shared.id }, coverAuto: true, coverNote: null });
      await http().delete(`${unitCosts}/${auto.id}`).set('Authorization', owner.auth).expect(204);
      const distinct = (await write(owner.auth, { ...fuelToday, notDuplicate: true }).expect(201))
        .body as VehicleExpense;
      expect(distinct).toMatchObject({ covers: null, duplicateReviewed: true });
      expect((await costOf(distinct.id)).possibleMatches).toEqual([]);
      expect(
        ((await unitReport().expect(200)).body as UnitProfitabilityReport).possibleDuplicates,
      ).toBe(0);
      await http()
        .delete(`${unitCosts}/${distinct.id}`)
        .set('Authorization', owner.auth)
        .expect(204);
      // The driver shares later: an identical cost is linked and who runs the money is told.
      await driverSharing(false);
      const waiting = (await write(owner.auth, fuelToday).expect(201)).body as VehicleExpense;
      expect(waiting.covers).toBeNull();
      expect(await duplicateNotices()).toBe(0);
      await driverSharing(true);
      await settle();
      expect(await costOf(waiting.id)).toMatchObject({
        covers: { id: shared.id },
        coverAuto: true,
      });
      expect(await duplicateNotices()).toBe(1);
      // Removing a link the system made keeps it from being linked or suggested again.
      await cover(owner.auth, waiting.id, null).expect(200);
      expect(await costOf(waiting.id)).toMatchObject({ covers: null, duplicateReviewed: true });
      await http()
        .delete(`${unitCosts}/${waiting.id}`)
        .set('Authorization', owner.auth)
        .expect(204);
      // A similar one (not identical) is only suggested, with a notice; the weekly reminder
      // repeats it once, until somebody says it is not a duplicate.
      await driverSharing(false);
      const similar = (await write(owner.auth, { ...fuelToday, amount: '13.00' }).expect(201))
        .body as VehicleExpense;
      await driverSharing(true);
      await settle();
      expect(await duplicateNotices()).toBe(2);
      expect(await costOf(similar.id)).toMatchObject({ covers: null, coverAuto: false });
      expect((await costOf(similar.id)).possibleMatches.map((r) => r.id)).toEqual([shared.id]);
      const reminders = app.get(ExpenseDuplicatesDigestService);
      expect(await reminders.run()).toBe(1);
      expect(await reminders.run()).toBe(0);
      await settle();
      expect(await duplicateNotices()).toBe(3);
      await cover(dispatcher.auth, similar.id, null, { notDuplicate: true }).expect(403);
      const dismissed = (
        await cover(owner.auth, similar.id, null, { notDuplicate: true }).expect(200)
      ).body as VehicleExpense;
      expect(dismissed).toMatchObject({ covers: null, duplicateReviewed: true });
      expect((await costOf(similar.id)).possibleMatches).toEqual([]);
      expect(
        ((await unitReport().expect(200)).body as UnitProfitabilityReport).possibleDuplicates,
      ).toBe(0);
      // Nothing left to remind about, even in a later week.
      expect(await reminders.run(new Date(Date.now() + 8 * 24 * 3_600_000))).toBe(0);
      await http()
        .delete(`${unitCosts}/${similar.id}`)
        .set('Authorization', owner.auth)
        .expect(204);

      const conflictMessage = async (res: Promise<request.Response>) =>
        ((await res).body as { error: { message: string } }).error.message;
      const reason = async (res: Promise<request.Response>) =>
        ((await res).body as { error: { reason?: string } }).error.reason;
      expect(await conflictMessage(assign(afternoon, coachBus.id, null).expect(409))).toMatch(
        /seat map/,
      );
      expect(await reason(assign(afternoon, coachBus.id, null).expect(409))).toBe(
        'VEHICLE_LAYOUT_MISMATCH',
      );
      expect(await reason(assign(afternoon, bus.id, null).expect(409))).toBe('VEHICLE_BUSY');
      // A vehicle of another mode never runs this bus route.
      await db.update(vehicles).set({ mode: 'car' }).where(eq(vehicles.id, spare.id));
      expect(await reason(assign(afternoon, spare.id, null).expect(409))).toBe(
        'VEHICLE_MODE_MISMATCH',
      );
      await db.update(vehicles).set({ mode: 'bus' }).where(eq(vehicles.id, spare.id));
      expect(await reason(assign(afternoon, spare.id, driver.user.id).expect(409))).toBe(
        'DRIVER_BUSY',
      );
      expect(await conflictMessage(assign(afternoon, bus.id, null).expect(409))).toMatch(
        /vehicle is on another trip/,
      );
      expect(
        await conflictMessage(assign(afternoon, spare.id, driver.user.id).expect(409)),
      ).toMatch(/driver is on another trip/);
      await assign(afternoon, null, agent.user.id).expect(400);
      await assign(afternoon, randomUUID(), null).expect(404);
      await assign({ ...afternoon, scheduleId: randomUUID() }, spare.id, null).expect(404);
      await assign(night, bus.id, driver.user.id).expect(200);
      await http()
        .patch(`${org}/vehicles/${spare.id}`)
        .set('Authorization', owner.auth)
        .send({ active: false })
        .expect(200);
      expect(await conflictMessage(assign(afternoon, spare.id, null).expect(409))).toMatch(
        /inactive/,
      );

      // --- Operational state (ADR-146): a vehicle that broke down is not assigned until it is back.
      const availability = (vehicleId: string, auth: string, body: object) =>
        http()
          .put(`${org}/vehicles/${vehicleId}/availability`)
          .set('Authorization', auth)
          .send(body);
      await availability(bus.id, driver.auth, { availability: 'breakdown', note: 'x' }).expect(403);
      await availability(bus.id, dispatcher.auth, { availability: 'breakdown' }).expect(400);
      await availability(bus.id, dispatcher.auth, { availability: 'sleeping', note: 'x' }).expect(
        400,
      );
      // Both transport apps are registered for push, so a notice would be logged for either.
      for (const person of [owner, dispatcher]) {
        await http()
          .post('/api/v1/me/push-devices')
          .set('Authorization', person.auth)
          .send({
            token: `ExponentPushToken[staff${randomUUID().slice(0, 8)}]`,
            app: 'transport',
            platform: 'android',
            locale: 'es',
          })
          .expect(204);
      }
      const broken = (
        await availability(bus.id, dispatcher.auth, {
          availability: 'breakdown',
          note: 'Se partió la correa',
        }).expect(200)
      ).body as FleetVehicle;
      expect(broken).toMatchObject({
        availability: 'breakdown',
        availabilityNote: 'Se partió la correa',
        availabilitySince: expect.any(String),
      });
      expect(await reason(assign(afternoon, bus.id, driver.user.id).expect(409))).toBe(
        'VEHICLE_UNAVAILABLE',
      );
      // The owner hears about it; the dispatcher who made the change does not.
      await app.get(NotificationsService).settled();
      const kindsOf = async (userId: string) =>
        (
          await db
            .select({ kind: notifications.kind })
            .from(notifications)
            .where(eq(notifications.userId, userId))
        ).map((n) => n.kind);
      expect(await kindsOf(owner.user.id)).toContain('vehicle_unavailable');
      expect(await kindsOf(dispatcher.user.id)).not.toContain('vehicle_unavailable');
      const stateBoard = (
        await http()
          .get(`${org}/dispatch`)
          .query({ date: afternoon.serviceDate })
          .set('Authorization', dispatcher.auth)
          .expect(200)
      ).body as DispatchBoard;
      expect(stateBoard.vehicles.find((v) => v.id === bus.id)?.availability).toBe('breakdown');
      const blockedAvailability = (
        await http()
          .get('/api/v1/trips/availability')
          .query({
            scheduleId: morning.scheduleId,
            serviceDate: date,
            from: caracas.id,
            to: maracaibo.id,
          })
          .expect(200)
      ).body as { bookable: boolean };
      expect(blockedAvailability.bookable).toBe(false);
      const blockedSearch = (
        await http()
          .get('/api/v1/search/departures')
          .query({ from: caracas.id, to: maracaibo.id, date })
          .expect(200)
      ).body as { scheduleId: string; operationalStatus: string }[];
      expect(
        blockedSearch.find((departure) => departure.scheduleId === morning.scheduleId)
          ?.operationalStatus,
      ).toBe('vehicle_unavailable');
      const unavailableBooking = await http()
        .post('/api/v1/bookings')
        .set('Authorization', anaBeforeConfirmation.auth)
        .send({
          scheduleId: morning.scheduleId,
          serviceDate: date,
          fromStopId: caracas.id,
          toStopId: maracaibo.id,
          passengers: [passenger('2')],
        })
        .expect(409);
      expect(unavailableBooking.body.error.reason).toBe('VEHICLE_UNAVAILABLE');
      await availability(bus.id, dispatcher.auth, {
        availability: 'maintenance',
        note: 'Cambio de cauchos',
      }).expect(200);
      const back = (
        await availability(bus.id, dispatcher.auth, { availability: 'available' }).expect(200)
      ).body as FleetVehicle;
      expect(back).toMatchObject({ availability: 'available', availabilityNote: null });
      const history = (
        await http()
          .get(`${org}/vehicles/${bus.id}/availability`)
          .set('Authorization', dispatcher.auth)
          .expect(200)
      ).body as VehicleAvailabilityEntry[];
      expect(history.map((h) => h.availability)).toEqual(['available', 'maintenance', 'breakdown']);
      expect(history[2]).toMatchObject({ note: 'Se partió la correa', days: 0 });
      await http()
        .get(`${org}/vehicles/${bus.id}/availability`)
        .set('Authorization', driver.auth)
        .expect(403);

      // --- A passenger books the morning trip; the driver sees it and who rides, without documents.
      const ana = await signIn();
      await http()
        .post('/api/v1/bookings')
        .set('Authorization', ana.auth)
        .send({
          scheduleId: morning.scheduleId,
          serviceDate: date,
          fromStopId: caracas.id,
          toStopId: maracaibo.id,
          passengers: [passenger('3')],
        })
        .expect(201);
      const trips = (
        await http().get('/api/v1/me/driving').set('Authorization', driver.auth).expect(200)
      ).body as DriverTrip[];
      expect(trips.map((t) => [t.departsAt, t.heldSeats])).toEqual([
        [`${date}T08:00:00-04:00`, 1],
        [`${date}T20:00:00-04:00`, 0],
      ]);
      expect(trips[0]).toMatchObject({
        id: assigned.tripId,
        organization: { id: organization.id },
        from: { id: caracas.id },
        to: { id: maracaibo.id },
        arrivesAt: `${date}T18:00:00-04:00`,
        vehicle: { plate: 'AB123CD' },
      });
      const manifest = (
        await http()
          .get(`/api/v1/me/driving/${assigned.tripId}/passengers`)
          .set('Authorization', driver.auth)
          .expect(200)
      ).body as DriverManifest;
      expect(manifest.passengers).toEqual([
        expect.objectContaining({ seatNumber: '3', firstName: 'Ana', bookingStatus: 'held' }),
      ]);
      expect(manifest.passengers[0]).not.toHaveProperty('documentNumber');
      // The pickup list goes stop by stop, in the route's order (ADR-052).
      expect(manifest.stops[0]).toMatchObject({ id: caracas.id, arrivedAt: null });
      expect(manifest.stops.at(-1)).toMatchObject({ id: maracaibo.id, arrivedAt: null });
      // A parcel changes state only when the assigned driver reaches its actual stop.
      const parcel = (
        await http()
          .post(`${org}/parcels`)
          .set('Authorization', owner.auth)
          .send({
            routeId: route.id,
            tripId: assigned.tripId,
            fromStopId: caracas.id,
            toStopId: maracaibo.id,
            senderName: 'María Pérez',
            senderPhone: '0414-1234567',
            receiverName: 'José Rojas',
            receiverPhone: '0424-7654321',
            description: 'Caja de repuestos',
            size: 'medium',
            amount: '10',
            currency: 'USD',
            payer: 'sender',
          })
          .expect(201)
      ).body as { id: string; status: string };
      expect(parcel.status).toBe('registered');
      // "Llegué" at a later stop cannot skip the origin.
      const atStop = (path: string, auth = driver.auth) =>
        http()
          .post(`/api/v1/me/driving/${assigned.tripId}/stops/${path}/arrived`)
          .set('Authorization', auth);
      await atStop(maracaibo.id).expect(409);
      const [passengerBooking] = await db
        .select({ id: bookings.id })
        .from(bookings)
        .where(and(eq(bookings.userId, ana.user.id), eq(bookings.tripId, assigned.tripId!)));
      await db
        .update(bookings)
        .set({ status: 'confirmed' })
        .where(eq(bookings.id, passengerBooking!.id));
      const first = (await atStop(caracas.id).expect(200)).body as DriverManifest['stops'];
      expect(first[0]!.arrivedAt).toEqual(expect.any(String));
      await http()
        .post(`${org}/parcels`)
        .set('Authorization', owner.auth)
        .send({
          routeId: route.id,
          tripId: assigned.tripId,
          fromStopId: caracas.id,
          toStopId: maracaibo.id,
          senderName: 'Pedro Pérez',
          senderPhone: '0414-1234568',
          receiverName: 'Luis Rojas',
          receiverPhone: '0424-7654322',
          description: 'Encomienda tardía',
          size: 'small',
          amount: '5',
          currency: 'USD',
          payer: 'sender',
        })
        .expect(409);
      const manifestAfterOrigin = (
        await http()
          .get(`/api/v1/me/driving/${assigned.tripId}/parcels`)
          .set('Authorization', driver.auth)
          .expect(200)
      ).body as { id: string; status: string; loadedAt: string | null }[];
      expect(manifestAfterOrigin.find((p) => p.id === parcel.id)).toMatchObject({
        status: 'in_transit',
        loadedAt: expect.any(String),
      });
      const again = (await atStop(caracas.id).expect(200)).body as DriverManifest['stops'];
      expect(again[0]!.arrivedAt).toBe(first[0]!.arrivedAt);
      await atStop(caracas.id, ana.auth).expect(404);
      await atStop('00000000-0000-4000-8000-000000000002').expect(404);
      const finalStops = (await atStop(maracaibo.id).expect(200)).body as DriverManifest['stops'];
      expect(finalStops[1]!.arrivedAt).toEqual(expect.any(String));
      await app.get(NotificationsService).settled();
      expect(
        (
          await db
            .select({ kind: inboxNotices.kind })
            .from(inboxNotices)
            .where(and(eq(inboxNotices.userId, ana.user.id), eq(inboxNotices.kind, 'trip_arrived')))
        ).map((notice) => notice.kind),
      ).toContain('trip_arrived');
      await db
        .update(bookings)
        .set({ status: 'held' })
        .where(eq(bookings.id, passengerBooking!.id));
      const manifestAtDestination = (
        await http()
          .get(`/api/v1/me/driving/${assigned.tripId}/parcels`)
          .set('Authorization', driver.auth)
          .expect(200)
      ).body as { id: string; status: string; arrivedAt: string | null }[];
      expect(manifestAtDestination.find((p) => p.id === parcel.id)).toMatchObject({
        status: 'arrived',
        arrivedAt: expect.any(String),
      });
      await http()
        .get(`/api/v1/me/driving/${assigned.tripId}/passengers`)
        .set('Authorization', ana.auth)
        .expect(404);

      // Operators see the assignment on the trip list.
      const listedTrips = (
        await http()
          .get(`${org}/trips`)
          .query({ date })
          .set('Authorization', owner.auth)
          .expect(200)
      ).body as TripSummary[];
      expect(listedTrips.find((t) => t.id === assigned.tripId)).toMatchObject({
        vehicle: { plate: 'AB123CD' },
        driver: { userId: driver.user.id },
        heldSeats: 1,
      });

      // --- Clearing the assignment frees the vehicle and the driver.
      await assign(morning, null, null).expect(200);
      await assign(afternoon, bus.id, driver.user.id).expect(409);
      await assign(night, null, null).expect(200);
      await assign(afternoon, bus.id, driver.user.id).expect(200);
      await http()
        .post(`${org}/dispatch/confirm`)
        .set('Authorization', dispatcher.auth)
        .send({ scheduleId: afternoon.scheduleId, serviceDate: date })
        .expect(200);
      expect(
        (
          (await http().get('/api/v1/me/driving').set('Authorization', driver.auth).expect(200))
            .body as DriverTrip[]
        ).map((t) => t.departsAt),
      ).toEqual([`${date}T14:00:00-04:00`]);

      // --- The driver marks the departure (from 2 hours before) and then the arrival.
      const [afternoonTrip] = (
        await http().get('/api/v1/me/driving').set('Authorization', driver.auth).expect(200)
      ).body as DriverTrip[];
      const mark = (step: 'depart' | 'arrive', auth = driver.auth, body: object = {}) =>
        http()
          .post(`/api/v1/me/driving/${afternoonTrip!.id}/${step}`)
          .set('Authorization', auth)
          .send(body);
      expect((await mark('depart').expect(409)).body.error.reason).toBe('TRIP_TOO_EARLY');
      await db
        .update(tripsTable)
        .set({ departsAt: sql`now() + interval '1 hour'` })
        .where(eq(tripsTable.id, afternoonTrip!.id));
      expect((await mark('arrive').expect(409)).body.error.reason).toBe('TRIP_WRONG_STEP');
      await mark('depart', ana.auth).expect(404);
      // Marked without signal 10 minutes ago and sent now (ADR-051): the phone's time is kept.
      const tappedAt = new Date(Date.now() - 10 * 60_000);
      await mark('depart', driver.auth, { at: 'ayer' }).expect(400);
      // A paid booking on this trip (Ana's, moved here for a moment): the departure tells her.
      await http()
        .post('/api/v1/me/push-devices')
        .set('Authorization', ana.auth)
        .send({
          token: `ExponentPushToken[ana${randomUUID().slice(0, 8)}]`,
          app: 'passenger',
          platform: 'android',
          locale: 'es',
        })
        .expect(204);
      const [anasBooking] = await db
        .select({ id: bookings.id, tripId: bookings.tripId, status: bookings.status })
        .from(bookings)
        .where(eq(bookings.userId, ana.user.id));
      await db
        .update(bookings)
        .set({ tripId: afternoonTrip!.id, status: 'confirmed' })
        .where(eq(bookings.id, anasBooking!.id));
      const departed = (
        await mark('depart', driver.auth, { at: tappedAt.toISOString() }).expect(200)
      ).body as DriverTrip;
      expect(Date.parse(departed.departedAt!)).toBe(tappedAt.getTime());
      await app.get(NotificationsService).settled();
      expect(
        (
          await db
            .select({ kind: notifications.kind })
            .from(notifications)
            .where(eq(notifications.userId, ana.user.id))
        ).map((n) => n.kind),
      ).toContain('trip_departed');
      await db
        .update(bookings)
        .set({ tripId: anasBooking!.tripId, status: anasBooking!.status })
        .where(eq(bookings.id, anasBooking!.id));
      expect(departed.arrivedAt).toBeNull();
      expect((await mark('depart').expect(409)).body.error.reason).toBe('TRIP_WRONG_STEP');
      // --- The real-time map (ADR-062): off by default, the line chooses who sees it.
      const liveUrl = `/api/v1/routes/${route.id}/live`;
      const bookingLiveUrl = `/api/v1/me/bookings/${anasBooking!.id}/live`;
      await db
        .update(bookings)
        .set({ tripId: afternoonTrip!.id, status: 'confirmed' })
        .where(eq(bookings.id, anasBooking!.id));
      await db
        .update(stops)
        .set({ location: { x: -62.64, y: 8.3 } })
        .where(eq(stops.id, caracas.id));
      await db
        .update(stops)
        .set({ location: { x: -62.64, y: 8.5 } })
        .where(eq(stops.id, maracaibo.id));
      expect(
        (await http().get(bookingLiveUrl).set('Authorization', ana.auth).expect(200)).body,
      ).toMatchObject({
        visibility: 'off',
        status: 'unavailable',
        position: null,
      });
      const send = (latitude: number, auth = driver.auth) =>
        http()
          .put(`/api/v1/me/driving/${afternoonTrip!.id}/position`)
          .set('Authorization', auth)
          .send({ latitude, longitude: -62.64 });
      await send(8.37).expect(204); // ignored: the route has no map
      expect((await http().get(liveUrl).expect(200)).body).toMatchObject({
        visibility: 'off',
        vehicles: [],
      });
      await http()
        .put(`/api/v1/me/driving/${afternoonTrip!.id}/sharing`)
        .set('Authorization', driver.auth)
        .send({ on: true })
        .expect(409);
      await http()
        .patch(routeUrl)
        .set('Authorization', owner.auth)
        .send({ liveMap: 'public', liveSharing: 'auto' })
        .expect(200);
      expect(
        (await http().get(bookingLiveUrl).set('Authorization', ana.auth).expect(200)).body,
      ).toMatchObject({
        visibility: 'public',
        status: 'no_signal',
        position: null,
      });
      const driving = (
        await http().get('/api/v1/me/driving').set('Authorization', driver.auth).expect(200)
      ).body as DriverTrip[];
      expect(driving[0]!.live).toEqual({ map: 'public', sharing: true });
      await send(8.37, ana.auth).expect(404); // not the driver of that trip
      await http()
        .put(`/api/v1/me/driving/${afternoonTrip!.id}/position`)
        .set('Authorization', driver.auth)
        .send({ latitude: 200, longitude: 0 })
        .expect(400);
      // The public sees each car with a short lag (ADR-063): the first position is not shown
      // yet; the second shows the first one.
      await send(8.37).expect(204);
      expect(((await http().get(liveUrl).expect(200)).body as RouteLive).vehicles).toEqual([]);
      await send(8.38).expect(204);
      const live = (await http().get(liveUrl).expect(200)).body as RouteLive;
      expect(live.visibility).toBe('public');
      expect(live.vehicles).toHaveLength(1);
      expect(live.vehicles[0]).toMatchObject({
        tripId: afternoonTrip!.id,
        position: { latitude: 8.37, longitude: -62.64 },
      });
      expect(live.vehicles[0]).not.toHaveProperty('driver');
      // Pausing hides the car at once; resuming and reporting shows it again.
      const sharing = (on: boolean) =>
        http()
          .put(`/api/v1/me/driving/${afternoonTrip!.id}/sharing`)
          .set('Authorization', driver.auth)
          .send({ on });
      await sharing(false).expect(204);
      expect(
        (await http().get(bookingLiveUrl).set('Authorization', ana.auth).expect(200)).body,
      ).toMatchObject({ status: 'paused', position: null });
      await send(8.38).expect(204); // ignored while paused
      expect(((await http().get(liveUrl).expect(200)).body as RouteLive).vehicles).toEqual([]);
      await sharing(true).expect(204);
      expect(
        (await http().get(bookingLiveUrl).set('Authorization', ana.auth).expect(200)).body,
      ).toMatchObject({ status: 'no_signal', position: null });
      await send(8.39).expect(204);
      await send(8.4).expect(204);
      expect(((await http().get(liveUrl).expect(200)).body as RouteLive).vehicles).toHaveLength(1);
      expect(
        (await http().get(bookingLiveUrl).set('Authorization', ana.auth).expect(200)).body,
      ).toMatchObject({
        status: 'sharing',
        position: { latitude: 8.4, longitude: -62.64 },
      });
      await db
        .update(tripsTable)
        .set({ departedAt: sql`now() - interval '320 minutes'` })
        .where(eq(tripsTable.id, afternoonTrip!.id));
      const eta = (await http().get(bookingLiveUrl).set('Authorization', ana.auth).expect(200)).body
        .eta as { earliestAt: string; latestAt: string } | null;
      expect(eta).not.toBeNull();
      expect(Date.parse(eta!.latestAt)).toBeGreaterThan(Date.parse(eta!.earliestAt));
      await db
        .update(tripsTable)
        .set({ departedAt: tappedAt })
        .where(eq(tripsTable.id, afternoonTrip!.id));
      // The private link a relative follows without an account: on, the same while on, a public
      // view without the passenger's data, off at once, a NEW secret when switched on again.
      const followUrl = `/api/v1/me/bookings/${anasBooking!.id}/follow-link`;
      await http()
        .post(`/api/v1/me/bookings/${randomUUID()}/follow-link`)
        .set('Authorization', ana.auth)
        .expect(404);
      const link = (await http().post(followUrl).set('Authorization', ana.auth).expect(200))
        .body as BookingFollowLink;
      expect(
        (
          (await http().post(followUrl).set('Authorization', ana.auth).expect(200))
            .body as BookingFollowLink
        ).token,
      ).toBe(link.token);
      const followed = (await http().get(`/api/v1/follow/${link.token}`).expect(200))
        .body as PublicFollow;
      expect(followed.departsAt).toBeTruthy();
      expect(['no_signal', 'sharing', 'paused']).toContain(followed.status);
      expect(JSON.stringify(followed)).not.toContain(ana.user.email);
      await http().get('/api/v1/follow/no-es-un-enlace').expect(404);
      await http().delete(followUrl).set('Authorization', ana.auth).expect(204);
      await http().delete(followUrl).set('Authorization', ana.auth).expect(204);
      await http().get(`/api/v1/follow/${link.token}`).expect(404);
      const relink = (await http().post(followUrl).set('Authorization', ana.auth).expect(200))
        .body as BookingFollowLink;
      expect(relink.token).not.toBe(link.token);
      await http().get(`/api/v1/follow/${relink.token}`).expect(200);
      // Arrived: the link is dead, and a new one cannot be made (the arrival is undone right after).
      await db
        .update(tripsTable)
        .set({ arrivedAt: new Date() })
        .where(eq(tripsTable.id, afternoonTrip!.id));
      await http().get(`/api/v1/follow/${relink.token}`).expect(404);
      await http().post(followUrl).set('Authorization', ana.auth).expect(409);
      await db
        .update(tripsTable)
        .set({ arrivedAt: null })
        .where(eq(tripsTable.id, afternoonTrip!.id));
      await db
        .update(bookings)
        .set({ tripId: anasBooking!.tripId, status: anasBooking!.status })
        .where(eq(bookings.id, anasBooking!.id));
      // --- Leaving the route (ADR-178): measured against the line between the stops' locations.
      await db
        .update(stops)
        .set({ location: { x: -62.64, y: 8.3 } })
        .where(eq(stops.id, caracas.id));
      await db
        .update(stops)
        .set({ location: { x: -62.64, y: 8.5 } })
        .where(eq(stops.id, maracaibo.id));
      const wander = (longitude: number) =>
        http()
          .put(`/api/v1/me/driving/${afternoonTrip!.id}/position`)
          .set('Authorization', driver.auth)
          .send({ latitude: 8.4, longitude });
      const deviations = async () =>
        (
          (
            await http()
              .get(`${org}/reports/punctuality`)
              .query({ from: addDays(todayInVenezuela(), -3), to: addDays(todayInVenezuela(), 3) })
              .set('Authorization', owner.auth)
              .expect(200)
          ).body as PunctualityReport
        ).deviations;
      await wander(-62.64).expect(204); // on the route
      expect(await deviations()).toEqual([]);
      await wander(-62.5).expect(204); // about 12 km to the side
      // A blip is not counted: it has to last a few minutes.
      expect(await deviations()).toEqual([]);
      await db
        .update(tripDeviations)
        .set({ startedAt: sql`now() - interval '5 minutes'` })
        .where(eq(tripDeviations.tripId, afternoonTrip!.id));
      await wander(-62.5).expect(204);
      expect(await deviations()).toEqual([
        {
          route: { id: route.id, name: expect.any(String) },
          trips: 1,
          episodes: 1,
          worstMeters: expect.any(Number),
        },
      ]);
      expect((await deviations())[0]!.worstMeters).toBeGreaterThan(10_000);
      // Back on the route closes the episode.
      await wander(-62.64).expect(204);
      const episodes = await db
        .select()
        .from(tripDeviations)
        .where(eq(tripDeviations.tripId, afternoonTrip!.id));
      expect(episodes).toHaveLength(1);
      expect(episodes[0]!.endedAt).not.toBeNull();
      // With the road loaded (ADR-304) the car is measured against it: a bend that goes through the
      // place that was 12 km off the straight line is no deviation any more.
      await db.insert(routeGeometries).values({
        routeId: route.id,
        points: [
          [8.3, -62.64],
          [8.4, -62.5],
          [8.5, -62.64],
        ],
        pointCount: 3,
        lengthKm: '40.0',
      });
      await wander(-62.5).expect(204);
      await db
        .update(tripDeviations)
        .set({ startedAt: sql`now() - interval '5 minutes'` })
        .where(eq(tripDeviations.tripId, afternoonTrip!.id));
      await wander(-62.5).expect(204);
      expect(
        await db.select().from(tripDeviations).where(eq(tripDeviations.tripId, afternoonTrip!.id)),
      ).toHaveLength(1);
      await db.delete(routeGeometries).where(eq(routeGeometries.routeId, route.id));
      // Only ticket holders: the public sees nothing.
      await http()
        .patch(routeUrl)
        .set('Authorization', owner.auth)
        .send({ liveMap: 'ticket_holders' })
        .expect(200);
      expect((await http().get(liveUrl).expect(200)).body).toMatchObject({
        visibility: 'ticket_holders',
        vehicles: [],
      });
      await http()
        .patch(routeUrl)
        .set('Authorization', owner.auth)
        .send({ liveMap: 'public' })
        .expect(200);
      // Ana has no paid booking on this trip: nothing to show her.
      await http()
        .get(`/api/v1/me/bookings/${randomUUID()}/live`)
        .set('Authorization', ana.auth)
        .expect(404);
      // A phone clock behind never arrives before leaving.
      const arrived = (
        await mark('arrive', driver.auth, {
          at: new Date(tappedAt.getTime() - 3600_000).toISOString(),
        }).expect(200)
      ).body as DriverTrip;
      expect(arrived.arrivedAt).toBe(departed.departedAt);
      // The arrival erases the car's position (ADR-062).
      expect(((await http().get(liveUrl).expect(200)).body as RouteLive).vehicles).toEqual([]);
      await mark('arrive').expect(409);
      // The finished trip shows in the driver's summary (ADR-152): quiet days included, nothing for Ana.
      const summary = (
        await http()
          .get('/api/v1/me/driving/summary')
          .query({ days: 7 })
          .set('Authorization', driver.auth)
          .expect(200)
      ).body as DriverSummary;
      expect(summary.days).toHaveLength(7);
      expect(summary.totals.trips).toBe(1);
      expect(summary.days.reduce((n, d) => n + d.trips, 0)).toBe(1);
      const quiet = (
        await http().get('/api/v1/me/driving/summary').set('Authorization', ana.auth).expect(200)
      ).body as DriverSummary;
      expect(quiet.totals).toMatchObject({ trips: 0, passengers: 0, rides: 0 });
      const progress = (
        (
          await http()
            .get(`${org}/trips`)
            .query({ date })
            .set('Authorization', owner.auth)
            .expect(200)
        ).body as TripSummary[]
      ).find((t) => t.id === afternoonTrip!.id);
      expect(progress).toMatchObject({
        departedAt: expect.any(String),
        arrivedAt: expect.any(String),
      });

      // --- Vehicle documents with their expiry; the board warns about the vehicle.
      const doc = (kind: string, body: object, auth = owner.auth) =>
        http()
          .put(`${org}/vehicles/${bus.id}/documents/${kind}`)
          .set('Authorization', auth)
          .send(body);
      // A road vehicle cannot be dispatched without a registered RCV policy.
      const uninsuredBus = (
        await addVehicle(owner.auth, { plate: 'UN123XX', seatLayoutId: sleeper.id }).expect(201)
      ).body as FleetVehicle;
      await assign(morning, uninsuredBus.id, null)
        .expect(409)
        .expect((res) => expect(res.body.error.reason).toBe('VEHICLE_INSURANCE_MISSING'));
      await doc('passport', { number: 'X', expiresOn: '2030-01-01' }).expect(400);
      await doc('insurance', { number: 'RCV-1', expiresOn: '31/12/2030' }).expect(400);
      await doc('insurance', { number: 'RCV-1', expiresOn: '2030-01-01' }, dispatcher.auth).expect(
        403,
      );
      await doc('registration', { number: 'CC-77', expiresOn: '2030-01-01' }).expect(200);
      const expired = (
        await doc('insurance', { number: 'RCV-1', expiresOn: addDays(today, -1) }).expect(200)
      ).body as FleetVehicle;
      expect(expired).toMatchObject({
        documentAlert: 'expired',
        documents: [
          { kind: 'registration', number: 'CC-77', status: 'valid' },
          { kind: 'insurance', number: 'RCV-1', status: 'expired' },
        ],
      });
      const warned = (
        await http()
          .get(`${org}/dispatch`)
          .query({ date })
          .set('Authorization', dispatcher.auth)
          .expect(200)
      ).body as DispatchBoard;
      expect(warned.vehicles.find((v) => v.id === bus.id)?.documentAlert).toBe('expired');
      // An expired RCV blocks the assignment; other documents only warn.
      await assign(morning, bus.id, null)
        .expect(409)
        .expect((res) => expect(res.body.error.reason).toBe('VEHICLE_INSURANCE_EXPIRED'));
      await doc('insurance', { number: 'RCV-2', expiresOn: addDays(today, 10) }).expect(200);
      await assign(morning, bus.id, null).expect(200);
      await assign(morning, null, null).expect(200);
      expect(
        (
          (await http().get(`${org}/vehicles`).set('Authorization', owner.auth).expect(200))
            .body as FleetVehicle[]
        ).find((v) => v.id === bus.id)?.documentAlert,
      ).toBe('expiring');
      // The scan of a paper (ADR-161): only for a registered document, checked by content, by
      // fleet managers; any member reads it, and removing the paper removes its file.
      const fileUrl = `${org}/vehicles/${bus.id}/documents/registration/file`;
      const scan = Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.from('copia')]);
      await http().get(fileUrl).set('Authorization', owner.auth).expect(404);
      await http()
        .put(`${org}/vehicles/${bus.id}/documents/transport_permit/file`)
        .set('Authorization', owner.auth)
        .attach('file', scan, 'permiso.pdf')
        .expect(404);
      await http()
        .put(fileUrl)
        .set('Authorization', owner.auth)
        .attach('file', Buffer.from('no es un documento'), 'x.pdf')
        .expect(400);
      await http()
        .put(fileUrl)
        .set('Authorization', dispatcher.auth)
        .attach('file', scan, 'registro.pdf')
        .expect(403);
      const withFile = (
        await http()
          .put(fileUrl)
          .set('Authorization', owner.auth)
          .attach('file', scan, 'registro.pdf')
          .expect(200)
      ).body as FleetVehicle;
      expect(withFile.documents.find((d) => d.kind === 'registration')?.hasFile).toBe(true);
      const opened = await http().get(fileUrl).set('Authorization', dispatcher.auth).expect(200);
      expect(opened.headers['content-type']).toContain('application/pdf');
      await http()
        .delete(`${org}/vehicles/${bus.id}/documents/registration`)
        .set('Authorization', owner.auth)
        .expect(200);
      await http().get(fileUrl).set('Authorization', owner.auth).expect(404);
      expect(
        (
          (
            await http()
              .delete(`${org}/vehicles/${bus.id}/documents/insurance`)
              .set('Authorization', owner.auth)
              .expect(200)
          ).body as FleetVehicle
        ).documentAlert,
      ).toBeNull();

      // --- A backup car (ADR-055): Ana's booking moves from the morning to the night departure.
      const move = (body: object, auth = owner.auth) =>
        http().post(`${org}/dispatch/move`).set('Authorization', auth).send(body);
      const toNight = {
        fromTripId: assigned.tripId,
        scheduleId: night.scheduleId,
        serviceDate: date,
      };
      await move(toNight, ana.auth).expect(404);
      await move({ ...toNight, scheduleId: morning.scheduleId }).expect(400);
      await move({ ...toNight, serviceDate: addDays(date, 1) }).expect(400);
      await http()
        .patch(`${org}/vehicles/${spare.id}`)
        .set('Authorization', owner.auth)
        .send({ active: true })
        .expect(200);
      await http()
        .put(`${org}/dispatch/assignment`)
        .set('Authorization', owner.auth)
        .send({
          scheduleId: night.scheduleId,
          serviceDate: date,
          vehicleId: spare.id,
          driverUserId: owner.user.id,
        })
        .expect(200);
      await http()
        .post(`${org}/dispatch/confirm`)
        .set('Authorization', owner.auth)
        .send({ scheduleId: night.scheduleId, serviceDate: date })
        .expect(200);
      await http()
        .post('/api/v1/me/push-devices')
        .set('Authorization', ana.auth)
        .send({
          token: `ExponentPushToken[ana${randomUUID().slice(0, 8)}]`,
          app: 'passenger',
          platform: 'android',
          locale: 'es',
        })
        .expect(204);
      const moved = (await move(toNight).expect(200)).body as MovePassengersResult;
      await app.get(NotificationsService).settled();
      expect(moved).toMatchObject({ moved: 1, skipped: [] });
      const [anaBooking] = (
        await http().get('/api/v1/me/bookings').set('Authorization', ana.auth).expect(200)
      ).body as Booking[];
      expect(anaBooking!.trip).toMatchObject({
        id: moved.tripId,
        departsAt: `${date}T20:00:00-04:00`,
      });
      // She keeps her seat; the morning departure is empty again.
      expect(anaBooking!.passengers.map((p) => p.seatNumber)).toEqual(['3']);
      expect(
        (
          await db
            .select({ kind: notifications.kind })
            .from(notifications)
            .where(eq(notifications.reference, anaBooking!.id))
        ).map((n) => n.kind),
      ).toContain('booking_moved');
      expect((await move(toNight).expect(400)).body.error.message).toMatch(/no passengers/);

      // A member who no longer drives stops seeing the trip.
      await http()
        .patch(`${org}/members/${driver.user.id}`)
        .set('Authorization', owner.auth)
        .send({ role: 'inspector' })
        .expect(204);
      expect(
        (await http().get('/api/v1/me/driving').set('Authorization', driver.auth).expect(200)).body,
      ).toEqual([]);

      const ben = { ...(await signIn()), day: addDays(today, 3) };
      // The bus lost its insurance earlier in this test: a new RCV lets it run again.
      await doc('insurance', { number: 'RCV-3', expiresOn: addDays(today, 30) }).expect(200);
      await assign({ ...morning, serviceDate: ben.day }, bus.id, owner.user.id).expect(200);
      await http()
        .post(`${org}/dispatch/confirm`)
        .set('Authorization', owner.auth)
        .send({ scheduleId: morning.scheduleId, serviceDate: ben.day })
        .expect(200);
      const firstLeg = (
        await http()
          .post('/api/v1/bookings')
          .set('Authorization', ben.auth)
          .send({
            scheduleId: morning.scheduleId,
            serviceDate: ben.day,
            fromStopId: caracas.id,
            toStopId: maracaibo.id,
            passengers: [passenger('5')],
          })
          .expect(201)
      ).body as Booking;
      expect(firstLeg.connection).toBeNull();
      // --- A journey with a change (ADR-201): the way back leaves Maracaibo at 20:00, two hours
      // after the morning bus arrives. Buying it links the two; a delay warns the passenger.
      const returnRoute = (
        await http()
          .post(`${org}/routes`)
          .set('Authorization', owner.auth)
          .send({
            name: 'Maracaibo – Caracas',
            stops: [
              { stopId: maracaibo.id, minutesFromOrigin: 0 },
              { stopId: caracas.id, minutesFromOrigin: 600 },
            ],
          })
          .expect(201)
      ).body as Route;
      const backUrl = `${org}/routes/${returnRoute.id}`;
      await http()
        .put(`${backUrl}/fares`)
        .set('Authorization', owner.auth)
        .send({
          fares: [
            { fromStopId: maracaibo.id, toStopId: caracas.id, amount: '25', currency: 'USD' },
          ],
        })
        .expect(200);
      const backRoute = (
        await http()
          .post(`${backUrl}/schedules`)
          .set('Authorization', owner.auth)
          .send({
            departureTime: '20:00',
            daysOfWeek: [0, 1, 2, 3, 4, 5, 6],
            validFrom: today,
            serviceClass: 'executive',
            seatLayoutId: sleeper.id,
          })
          .expect(201)
      ).body as Route;
      await http()
        .post(`${backUrl}/status`)
        .set('Authorization', owner.auth)
        .send({ status: 'active' })
        .expect(200);
      const returnScheduleId = backRoute.schedules[0]!.id;
      await http()
        .put(`${org}/dispatch/assignment`)
        .set('Authorization', owner.auth)
        .send({
          scheduleId: returnScheduleId,
          serviceDate: ben.day,
          vehicleId: bus.id,
          driverUserId: owner.user.id,
        })
        .expect(200);
      await http()
        .post(`${org}/dispatch/confirm`)
        .set('Authorization', owner.auth)
        .send({ scheduleId: returnScheduleId, serviceDate: ben.day })
        .expect(200);
      const secondLeg = (
        await http()
          .post('/api/v1/bookings')
          .set('Authorization', ben.auth)
          .send({
            scheduleId: returnScheduleId,
            serviceDate: ben.day,
            fromStopId: maracaibo.id,
            toStopId: caracas.id,
            passengers: [passenger('6')],
          })
          .expect(201)
      ).body as Booking;
      expect(secondLeg.connection).toMatchObject({
        fromBooking: { id: firstLeg.id, code: firstLeg.code },
        atRisk: false,
      });
      const delayFirst = (minutes: number) =>
        http()
          .post(`${org}/dispatch/delay`)
          .set('Authorization', owner.auth)
          .send({ tripId: firstLeg.trip.id, minutes });
      const connectionNotices = async () =>
        (
          await db
            .select({ kind: inboxNotices.kind })
            .from(inboxNotices)
            .where(eq(inboxNotices.userId, ben.user.id))
        ).filter((n) => n.kind === 'connection_at_risk').length;
      // 30 minutes late still leaves time to change; 120 does not, and the passenger is warned once.
      await delayFirst(30).expect(200);
      await app.get(NotificationsService).settled();
      expect(await connectionNotices()).toBe(0);
      await delayFirst(120).expect(200);
      await delayFirst(120).expect(200);
      await app.get(NotificationsService).settled();
      expect(await connectionNotices()).toBe(1);
      const warnedLeg = (
        await http()
          .get(`/api/v1/me/bookings/${secondLeg.id}`)
          .set('Authorization', ben.auth)
          .expect(200)
      ).body as Booking;
      expect(warnedLeg.connection).toMatchObject({ atRisk: true });
      const options = (
        await http()
          .get(`/api/v1/me/bookings/${secondLeg.id}/connection-alternatives`)
          .set('Authorization', ben.auth)
          .expect(200)
      ).body as ConnectionAlternatives;
      expect(options.expectedArrival).toBe(`${ben.day}T20:00:00-04:00`);
      expect(Array.isArray(options.departures)).toBe(true);
      // A booking that connects to nothing has no alternatives, and nobody else may ask.
      await http()
        .get(`/api/v1/me/bookings/${firstLeg.id}/connection-alternatives`)
        .set('Authorization', ben.auth)
        .expect(404);
      await http()
        .get(`/api/v1/me/bookings/${secondLeg.id}/connection-alternatives`)
        .set('Authorization', owner.auth)
        .expect(404);
      await delayFirst(0).expect(200);
    },
  );
});
