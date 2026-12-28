import { randomInt, randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import {
  type DriverExpense,
  type ProfitSummary,
  todayInVenezuela,
  type AdminBookingLookup,
  type AuthResponse,
  type Booking,
  type CashSale,
  type CashSalesDay,
  type Departure,
  type DriverEarnings,
  type Route,
  type SalesReport,
  type Stop,
  type TicketValidation,
  type TripManifest,
  type TripAvailability,
  type DriverRouteOption,
  type SetServiceNoticeResult,
  type DriverTrip,
  type MyProblemReport,
  type PlatformMetrics,
  type ProblemReport,
  type ScheduleClosure,
  type OfficialFare,
  type OfficialFareViolation,
} from '@vtp/shared-types';
import { eq } from 'drizzle-orm';
import request from 'supertest';
import { addDays } from '../src/modules/network/departures.js';
import { DatabaseService } from '../src/database/database.service.js';
import { notifications } from '../src/modules/notifications/notifications.schema.js';
import { NotificationsService } from '../src/modules/notifications/notifications.service.js';
import { bookings, problemReports } from '../src/modules/bookings/bookings.schema.js';
import { users } from '../src/modules/identity/identity.schema.js';
import { memberships } from '../src/modules/organizations/organizations.schema.js';

const expectDatabase = process.env.E2E_EXPECT_DATABASE === 'true';

describe.runIf(expectDatabase)('Suburban frequency service and open tickets (e2e)', () => {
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

  const register = async (name: string) => {
    const body = (
      await http()
        .post('/api/v1/auth/register')
        .send({
          email: `suburban-${name}-${run}@example.test`,
          password: 'una frase larga de prueba',
          firstName: name,
          lastName: 'Prueba',
          client: 'web',
          acceptTerms: true,
        })
        .expect(201)
    ).body as AuthResponse;
    return { ...body, auth: `Bearer ${body.tokens.accessToken}` };
  };

  it(
    'sells open tickets for the day, numbers them and pays the driver who validates them',
    { timeout: 30_000 },
    async () => {
      const db = app.get(DatabaseService).db;
      const admin = await register('admin');
      const owner = await register('linea');
      const driver = await register('Jose');
      const passenger = await register('pasajera');
      await db.update(users).set({ platformRole: 'admin' }).where(eq(users.id, admin.user.id));

      const stop = async (name: string) =>
        (
          await http()
            .post('/api/v1/admin/stops')
            .set('Authorization', admin.auth)
            .send({ kind: 'stop', name: `${name} ${run}`, city: 'Maracay', state: 'Aragua' })
            .expect(201)
        ).body as Stop;
      const centro = await stop('Centro');
      const turmero = await stop('Turmero');
      const { organization } = (
        await http()
          .post('/api/v1/organizations')
          .set('Authorization', owner.auth)
          .send({
            type: 'bus_company',
            legalName: `Línea Turmero ${run}`,
            rif: `J-${randomInt(10_000_000, 99_999_999)}-1`,
          })
          .expect(201)
      ).body as { organization: { id: string } };
      await http()
        .post(`/api/v1/admin/organizations/${organization.id}/review`)
        .set('Authorization', admin.auth)
        .send({ decision: 'approve' })
        .expect(200);
      const org = `/api/v1/organizations/${organization.id}`;
      await http()
        .put(`/api/v1/admin/organizations/${organization.id}/policy`)
        .set('Authorization', admin.auth)
        .send({ commissionRate: '10', refundTiers: null })
        .expect(200);
      await db
        .insert(memberships)
        .values({ organizationId: organization.id, userId: driver.user.id, role: 'driver' });

      const route = (
        await http()
          .post(`${org}/routes`)
          .set('Authorization', owner.auth)
          .send({
            name: `Maracay – Turmero ${run}`,
            scope: 'suburban',
            stops: [
              { stopId: centro.id, minutesFromOrigin: 0 },
              { stopId: turmero.id, minutesFromOrigin: 35 },
            ],
          })
          .expect(201)
      ).body as Route;
      await http()
        .put(`${org}/routes/${route.id}/fares`)
        .set('Authorization', owner.auth)
        .send({
          fares: [{ fromStopId: centro.id, toStopId: turmero.id, amount: '0.50', currency: 'USD' }],
        })
        .expect(200);
      const today = todayInVenezuela();
      const schedule = {
        departureTime: '00:00',
        daysOfWeek: [0, 1, 2, 3, 4, 5, 6],
        validFrom: today,
        serviceClass: 'standard',
        seats: 2,
      };
      const schedules = `${org}/routes/${route.id}/schedules`;
      const post = (body: object) =>
        http().post(schedules).set('Authorization', owner.auth).send(body);
      // Both fields or neither, a sensible headway, the last unit after the first.
      await post({ ...schedule, headwayMinutes: 30 }).expect(400);
      await post({ ...schedule, headwayMinutes: 2, lastDepartureTime: '23:59' }).expect(400);
      await post({
        ...schedule,
        departureTime: '06:00',
        headwayMinutes: 30,
        lastDepartureTime: '05:00',
      }).expect(400);
      const created = (
        await post({ ...schedule, headwayMinutes: 30, lastDepartureTime: '23:59' }).expect(201)
      ).body as Route;
      const scheduleId = created.schedules[0]!.id;
      expect(created.schedules[0]).toMatchObject({
        headwayMinutes: 30,
        lastDepartureTime: '23:59',
      });
      await http()
        .post(`${org}/routes/${route.id}/status`)
        .set('Authorization', owner.auth)
        .send({ status: 'active' })
        .expect(200);

      // --- Search: one entry for the day, a unit every 30 minutes, 2 seats × 48 units.
      const [departure] = (
        await http()
          .get(`/api/v1/search/departures?from=${centro.id}&to=${turmero.id}&date=${today}`)
          .expect(200)
      ).body as Departure[];
      expect(departure).toMatchObject({
        scheduleId,
        headwayMinutes: 30,
        departsAt: `${today}T00:00:00-04:00`,
        lastDepartsAt: `${today}T23:59:00-04:00`,
        seats: 96,
        seatsAvailable: 96,
      });
      const availability = (
        await http()
          .get(
            `/api/v1/trips/availability?scheduleId=${scheduleId}&serviceDate=${today}&from=${centro.id}&to=${turmero.id}`,
          )
          .expect(200)
      ).body as TripAvailability;
      expect(availability).toMatchObject({ headwayMinutes: 30, layout: null, capacity: 96 });

      // --- An open ticket: no seat to choose, the API numbers it.
      const person = (name: string) => ({
        firstName: name,
        lastName: 'Prueba',
        documentType: 'V',
        documentNumber: String(randomInt(10_000_000, 30_000_000)),
      });
      const book = (passengers: object[]) =>
        http().post('/api/v1/bookings').set('Authorization', passenger.auth).send({
          scheduleId,
          serviceDate: today,
          fromStopId: centro.id,
          toStopId: turmero.id,
          passengers,
        });
      await book([{ ...person('Ana'), seatNumber: '1' }])
        .expect(400)
        .expect((res) => expect(res.body.error.message).toMatch(/open tickets/));
      const booking = (await book([person('Ana'), person('Luis')]).expect(201)).body as Booking;
      expect(booking.passengers.map((p) => p.seatNumber)).toEqual(['1', '2']);
      expect(booking.trip).toMatchObject({ headwayMinutes: 30 });
      // Valid from the first unit until the last one arrives (23:59 + 35 min, after midnight).
      const tomorrow = new Date(Date.parse(today) + 86_400_000).toISOString().slice(0, 10);
      expect(booking.trip).toMatchObject({
        departsAt: `${today}T00:00:00-04:00`,
        arrivesAt: `${tomorrow}T00:34:00-04:00`,
      });

      // --- Paid like any booking: 2 × 0.50 + 10 % service fee.
      const payment = (
        await http()
          .post(`/api/v1/me/bookings/${booking.id}/payments`)
          .set('Authorization', passenger.auth)
          .send({ method: 'usdt' })
          .expect(201)
      ).body as { id: string };
      const paid = (
        await http()
          .post(`/api/v1/me/payments/${payment.id}/simulate`)
          .set('Authorization', passenger.auth)
          .send({})
          .expect(200)
      ).body as Booking;
      expect(paid).toMatchObject({ status: 'confirmed', total: { amount: '1.10' } });
      // The next ticket of the day takes the next number.
      const next = (await book([person('Rosa')]).expect(201)).body as Booking;
      expect(next.passengers[0]!.seatNumber).toBe('3');

      // --- At the door (ADR-054): only where the line offers it, with its surcharge per passenger.
      const door = {
        reference: 'Calle principal, frente a la bodega amarilla',
        latitude: 10.25,
        longitude: -67.6,
      };
      const bookAtDoor = (pickup: object, extra: object = {}) =>
        http()
          .post('/api/v1/bookings')
          .set('Authorization', passenger.auth)
          .send({
            scheduleId,
            serviceDate: today,
            fromStopId: centro.id,
            toStopId: turmero.id,
            passengers: [person('Eva')],
            pickup,
            ...extra,
          });
      await bookAtDoor(door).expect(400);
      await http()
        .patch(`${org}/routes/${route.id}`)
        .set('Authorization', owner.auth)
        .send({ doorPickupSurcharge: '0.70' })
        .expect(200);
      const [offered] = (
        await http()
          .get(`/api/v1/search/departures?from=${centro.id}&to=${turmero.id}&date=${today}`)
          .expect(200)
      ).body as Departure[];
      expect(offered!.doorPickupSurcharge).toBe('0.70');
      await bookAtDoor({ reference: 'casa' }).expect(400);
      const atDoor = (await bookAtDoor(door).expect(201)).body as Booking;
      expect(atDoor).toMatchObject({
        fares: '1.20',
        pickup: { ...door, surcharge: '0.70' },
        passengers: [expect.objectContaining({ fare: '1.20' })],
      });
      // The line (and its driver) see where to pick Eva up.
      const doorManifest = (
        await http()
          .get(`${org}/trips/${atDoor.trip.id}/manifest`)
          .set('Authorization', owner.auth)
          .expect(200)
      ).body as TripManifest;
      expect(doorManifest.passengers.find((p) => p.firstName === 'Eva')!.pickup).toEqual(door);

      // --- The driver (now allowed to validate) boards the ticket on any unit and earns it.
      const validate = (qr: string) =>
        http()
          .post(`${org}/tickets/validate`)
          .set('Authorization', driver.auth)
          .send({ qr })
          .expect(200)
          .then((res) => res.body as TicketValidation);
      expect((await validate(paid.passengers[0]!.ticket!.qr)).result).toBe('boarded');
      expect((await validate(paid.passengers[1]!.ticket!.qr)).result).toBe('boarded');
      const [stored] = await db
        .select({ driver: bookings.boardingDriverUserId })
        .from(bookings)
        .where(eq(bookings.id, booking.id));
      expect(stored?.driver).toBe(driver.user.id);
      const earnings = (
        await http().get('/api/v1/me/earnings').set('Authorization', driver.auth).expect(200)
      ).body as DriverEarnings;
      expect(earnings.balances).toEqual([
        expect.objectContaining({
          organization: expect.objectContaining({ id: organization.id }),
          currency: 'USD',
          balance: '1.00',
        }),
      ]);

      // --- "My profit" (ADR-075): what the app paid, minus the driver's own expenses.
      const profit = async () =>
        (await http().get('/api/v1/me/profit').set('Authorization', driver.auth).expect(200))
          .body as ProfitSummary;
      expect((await profit()).byCurrency).toEqual([
        expect.objectContaining({
          currency: 'USD',
          appEarned: '1.00',
          expenses: '0.00',
          net: '1.00',
        }),
      ]);
      const fuel = (
        await http()
          .post('/api/v1/me/expenses')
          .set('Authorization', driver.auth)
          .send({ kind: 'fuel', amount: '0.25', currency: 'USD' })
          .expect(201)
      ).body as DriverExpense;
      expect((await profit()).byCurrency).toEqual([
        expect.objectContaining({
          currency: 'USD',
          appEarned: '1.00',
          expenses: '0.25',
          net: '0.75',
        }),
      ]);
      await http()
        .delete(`/api/v1/me/expenses/${fuel.id}`)
        .set('Authorization', passenger.auth)
        .expect(404);
      await http()
        .delete(`/api/v1/me/expenses/${fuel.id}`)
        .set('Authorization', driver.auth)
        .expect(204);

      // --- Cash: the driver records who paid in cash; the amount is the published fare.
      const cash = (body: object, auth = driver.auth) =>
        http().post(`${org}/cash-sales`).set('Authorization', auth).send(body);
      const segment = { routeId: route.id, fromStopId: centro.id, toStopId: turmero.id };
      await cash({ ...segment, passengers: 3 }, passenger.auth).expect(404);
      await cash({ ...segment, passengers: 0 }).expect(400);
      await cash({ ...segment, fromStopId: turmero.id, toStopId: centro.id, passengers: 1 }).expect(
        400,
      );
      const sale = (await cash({ ...segment, passengers: 3 }).expect(201)).body as CashSale;
      expect(sale).toMatchObject({
        passengers: 3,
        amount: '1.50',
        currency: 'USD',
        serviceDate: today,
        driver: { id: driver.user.id, name: 'Jose Prueba' },
        voidedAt: null,
      });
      const mistake = (await cash({ ...segment, passengers: 2 }).expect(201)).body as CashSale;
      const myDay = async () =>
        (await http().get(`${org}/cash-sales/mine`).set('Authorization', driver.auth).expect(200))
          .body as CashSalesDay;
      expect((await myDay()).totals).toEqual([{ currency: 'USD', passengers: 5, amount: '2.50' }]);
      // Only who recorded it can void it, the same day.
      await http()
        .post(`${org}/cash-sales/${mistake.id}/void`)
        .set('Authorization', owner.auth)
        .send({ reason: 'Registro duplicado' })
        .expect(404);
      expect(
        (
          await http()
            .post(`${org}/cash-sales/${mistake.id}/void`)
            .set('Authorization', driver.auth)
            .send({ reason: 'Registro duplicado' })
            .expect(200)
        ).body,
      ).toMatchObject({ voidReason: 'Registro duplicado' });
      const day = await myDay();
      expect(day.sales).toHaveLength(2);
      expect(day.totals).toEqual([{ currency: 'USD', passengers: 3, amount: '1.50' }]);

      // Recorded without signal and sent later, twice (ADR-051): kept once, on the day it was sold
      // (at most 48 hours back), so today's numbers do not change.
      const offline = {
        ...segment,
        passengers: 2,
        clientId: randomUUID(),
        soldAt: new Date(Date.now() - 30 * 24 * 3600_000).toISOString(),
      };
      const first = (await cash(offline).expect(201)).body as CashSale;
      const again = (await cash(offline).expect(201)).body as CashSale;
      expect(again.id).toBe(first.id);
      await cash({
        ...offline,
        soldAt: new Date(Date.now() - 24 * 3600_000).toISOString(),
      }).expect(409);
      expect(first.serviceDate).toBe(todayInVenezuela(new Date(Date.now() - 48 * 3600_000)));
      expect(first.serviceDate).not.toBe(today);
      await cash({ ...offline, soldAt: 'ayer' }).expect(400);

      // The operator's sales report counts cash apart from app sales.
      const report = (
        await http()
          .get(`${org}/reports/sales?from=${today}&to=${today}`)
          .set('Authorization', owner.auth)
          .expect(200)
      ).body as SalesReport;
      expect(report.cash).toEqual({
        totals: [{ currency: 'USD', passengers: 3, amount: '1.50' }],
        // Dollars need no rate; the bolívar value depends on the BCV rate on record (ADR-194).
        reference: expect.objectContaining({ usd: '1.50' }),
        byRoute: [
          {
            route: { id: route.id, name: route.name },
            currency: 'USD',
            passengers: 3,
            amount: '1.50',
          },
        ],
      });

      // --- Support finds the booking by the code the passenger sends by WhatsApp.
      const lookup = (code: string, auth = admin.auth) =>
        http().get(`/api/v1/admin/bookings/by-code/${code}`).set('Authorization', auth);
      const found = (await lookup(booking.code.slice(4).toLowerCase()).expect(200))
        .body as AdminBookingLookup;
      expect(found.booking).toMatchObject({ id: booking.id, status: 'confirmed' });
      expect(found.customer).toMatchObject({
        name: 'pasajera Prueba',
        email: `suburban-pasajera-${run}@example.test`,
      });
      await lookup(booking.code, passenger.auth).expect(403);
      await lookup('VTP-000000').expect(404);
      await lookup('nada').expect(404);

      // --- "Voy saliendo" (ADR-056): once the line allows it, the driver publishes a departure.
      const myRoutes = async () =>
        (
          await http()
            .get('/api/v1/me/driving/routes')
            .set('Authorization', driver.auth)
            .expect(200)
        ).body as DriverRouteOption[];
      expect(await myRoutes()).toEqual([]);
      await http()
        .patch(`${org}/routes/${route.id}`)
        .set('Authorization', owner.auth)
        .send({ driverDepartures: true })
        .expect(200);
      expect((await myRoutes()).map((r) => r.id)).toEqual([route.id]);
      const publish = (body: object, auth = driver.auth) =>
        http().post('/api/v1/me/driving/departures').set('Authorization', auth).send(body);
      // Ten minutes from now, Venezuelan clock (skipped close to midnight: it must be today).
      const soon = new Date(Date.now() + 10 * 60_000 - 4 * 3_600_000).toISOString();
      if (soon.slice(0, 10) === today) {
        const departureTime = soon.slice(11, 16);
        await publish({ routeId: route.id, departureTime, seats: 9 }).expect(400);
        await publish({ routeId: route.id, departureTime, seats: 4 }, passenger.auth).expect(404);
        const published = (
          await publish({ routeId: route.id, departureTime, seats: 4 }).expect(201)
        ).body as DriverTrip;
        expect(published).toMatchObject({
          capacity: 4,
          departsAt: `${today}T${departureTime}:00-04:00`,
        });
        // Passengers find it like any departure.
        const found = (
          (
            await http()
              .get(`/api/v1/search/departures?from=${centro.id}&to=${turmero.id}&date=${today}`)
              .expect(200)
          ).body as Departure[]
        ).find((d) => d.departsAt === published.departsAt && d.headwayMinutes === null);
        expect(found).toMatchObject({ seats: 4, seatsAvailable: 4 });
      }

      // --- "Sin servicio" (ADR-058): the line says the route is not running.
      await http()
        .post('/api/v1/me/push-devices')
        .set('Authorization', passenger.auth)
        .send({
          token: `ExponentPushToken[pasajera${run}]`,
          app: 'passenger',
          platform: 'android',
          locale: 'es',
        })
        .expect(204);
      const notice = (reason: string | null, auth = owner.auth) =>
        http()
          .post(`${org}/dispatch/service-notice`)
          .set('Authorization', auth)
          .send({ routeId: route.id, reason });
      await notice('Sin gasolina hoy', passenger.auth).expect(404);
      await notice('no').expect(400);
      const suspended = (await notice('Sin gasolina hoy').expect(200))
        .body as SetServiceNoticeResult;
      expect(suspended).toMatchObject({
        serviceNotice: { reason: 'Sin gasolina hoy' },
        notified: 1,
      });
      await app.get(NotificationsService).settled();
      expect(
        (
          await db
            .select({ kind: notifications.kind })
            .from(notifications)
            .where(eq(notifications.userId, passenger.user.id))
        ).map((n) => n.kind),
      ).toContain('service_suspended');
      const flagged = (
        (
          await http()
            .get(`/api/v1/search/departures?from=${centro.id}&to=${turmero.id}&date=${today}`)
            .expect(200)
        ).body as Departure[]
      ).find((d) => d.scheduleId === scheduleId);
      expect(flagged!.serviceNotice).toMatchObject({ reason: 'Sin gasolina hoy' });
      expect(
        (
          (
            await http()
              .get(
                `/api/v1/trips/availability?scheduleId=${scheduleId}&serviceDate=${today}&from=${centro.id}&to=${turmero.id}`,
              )
              .expect(200)
          ).body as TripAvailability
        ).bookable,
      ).toBe(false);
      expect((await book([person('Pepe')]).expect(409)).body.error.reason).toBe(
        'SERVICE_SUSPENDED',
      );
      // The line's own drivers cannot publish a departure on it either.
      expect(await myRoutes()).toEqual([]);
      const resumed = (await notice(null).expect(200)).body as SetServiceNoticeResult;
      expect(resumed).toEqual({ serviceNotice: null, notified: 0 });
      expect((await myRoutes()).map((r) => r.id)).toEqual([route.id]);
      expect(
        (
          (
            await http()
              .get(
                `/api/v1/trips/availability?scheduleId=${scheduleId}&serviceDate=${today}&from=${centro.id}&to=${turmero.id}`,
              )
              .expect(200)
          ).body as TripAvailability
        ).bookable,
      ).toBe(true);

      // --- Days without service (ADR-085): a holiday set ahead; a day with passengers is refused.
      const closuresPath = `${org}/routes/${route.id}/closures`;
      const closeDay = (body: object, auth = owner.auth) =>
        http().post(closuresPath).set('Authorization', auth).send(body);
      const holiday = addDays(today, 3);
      await closeDay({ serviceDate: holiday, reason: 'Feriado' }, passenger.auth).expect(404);
      await closeDay({ serviceDate: holiday, reason: 'x' }).expect(400);
      await closeDay({ serviceDate: addDays(today, -1), reason: 'Ayer' }).expect(400);
      await closeDay({ serviceDate: holiday, scheduleId: randomUUID(), reason: 'Feriado' }).expect(
        404,
      );
      expect(
        (await closeDay({ serviceDate: today, reason: 'Hoy' }).expect(409)).body.error.reason,
      ).toBe('CLOSURE_HAS_BOOKINGS');
      const closure = (await closeDay({ serviceDate: holiday, reason: 'Feriado' }).expect(201))
        .body as ScheduleClosure;
      expect(closure).toMatchObject({ routeId: route.id, scheduleId: null, serviceDate: holiday });
      expect(
        (await closeDay({ serviceDate: holiday, reason: 'Otra vez' }).expect(409)).body.error
          .reason,
      ).toBe('CLOSURE_EXISTS');
      const closedList = (
        await http().get(closuresPath).set('Authorization', owner.auth).expect(200)
      ).body as ScheduleClosure[];
      expect(closedList.map((c) => c.serviceDate)).toEqual([holiday]);
      const searchOn = async (date: string) =>
        (
          (
            await http()
              .get(`/api/v1/search/departures?from=${centro.id}&to=${turmero.id}&date=${date}`)
              .expect(200)
          ).body as Departure[]
        ).filter((d) => d.scheduleId === scheduleId);
      expect(await searchOn(holiday)).toEqual([]);
      expect((await searchOn(addDays(today, 2))).length).toBeGreaterThan(0);
      await http()
        .post('/api/v1/bookings')
        .set('Authorization', passenger.auth)
        .send({
          scheduleId,
          serviceDate: holiday,
          fromStopId: centro.id,
          toStopId: turmero.id,
          passengers: [person('Pepe')],
        })
        .expect(404);
      await http()
        .delete(`${closuresPath}/${closure.id}`)
        .set('Authorization', passenger.auth)
        .expect(404);
      await http()
        .delete(`${closuresPath}/${closure.id}`)
        .set('Authorization', owner.auth)
        .expect(204);
      expect((await searchOn(holiday)).length).toBeGreaterThan(0);

      // --- "Reportar un problema" (ADR-059): the passenger reports, the line answers.
      const reportPath = `/api/v1/me/bookings/${paid.id}/problem-report`;
      const reportIt = (body: object, auth = passenger.auth) =>
        http().post(reportPath).set('Authorization', auth).send(body);
      const original = await db
        .select({ departsAt: bookings.departsAt, arrivesAt: bookings.arrivesAt })
        .from(bookings)
        .where(eq(bookings.id, paid.id));
      await reportIt({ kind: 'overcharged' }, owner.auth).expect(404);
      await reportIt({ kind: 'other' }).expect(400);
      await reportIt({ kind: 'nope' }).expect(400);
      // Before the departure, and after the 7-day window, it is refused.
      await db
        .update(bookings)
        .set({ departsAt: new Date(Date.now() + 86_400_000) })
        .where(eq(bookings.id, paid.id));
      expect((await reportIt({ kind: 'overcharged' }).expect(409)).body.error.reason).toBe(
        'PROBLEM_TOO_EARLY',
      );
      await db
        .update(bookings)
        .set({
          departsAt: new Date(Date.now() - 9 * 86_400_000),
          arrivesAt: new Date(Date.now() - 8 * 86_400_000),
        })
        .where(eq(bookings.id, paid.id));
      expect((await reportIt({ kind: 'overcharged' }).expect(409)).body.error.reason).toBe(
        'PROBLEM_WINDOW_CLOSED',
      );
      await db.update(bookings).set(original[0]!).where(eq(bookings.id, paid.id));
      await http().get(reportPath).set('Authorization', passenger.auth).expect(200).expect({});
      const filed = (
        await reportIt({
          kind: 'overcharged',
          comment: 'Me cobraron 3 y la tarifa es 0.50',
        }).expect(201)
      ).body as MyProblemReport;
      expect(filed).toMatchObject({ kind: 'overcharged', status: 'open', resolution: null });
      expect((await reportIt({ kind: 'incomplete_route' }).expect(409)).body.error.reason).toBe(
        'PROBLEM_ALREADY_REPORTED',
      );
      // The line (bookings.view) reads it; a driver cannot, nor answer it.
      const problems = (status = 'open') =>
        http()
          .get(`${org}/problem-reports?status=${status}`)
          .set('Authorization', owner.auth)
          .expect(200)
          .then((res) => res.body as ProblemReport[]);
      await http().get(`${org}/problem-reports`).set('Authorization', driver.auth).expect(403);
      const [open] = await problems();
      expect(open).toMatchObject({
        id: filed.id,
        bookingCode: paid.code,
        kind: 'overcharged',
        comment: 'Me cobraron 3 y la tarifa es 0.50',
        route: { id: route.id },
      });
      // The platform sees the count per company.
      const metrics = (
        await http().get('/api/v1/admin/metrics').set('Authorization', admin.auth).expect(200)
      ).body as PlatformMetrics;
      expect(metrics.problemReports.open).toBeGreaterThanOrEqual(1);
      expect(
        metrics.problemReports.byOrganization.find((o) => o.organization.id === organization.id),
      ).toMatchObject({ opened: 1, open: 1 });
      const answer = (resolution: string, auth = owner.auth) =>
        http()
          .post(`${org}/problem-reports/${filed.id}/resolve`)
          .set('Authorization', auth)
          .send({ resolution });
      await answer('Hablamos con el conductor', driver.auth).expect(403);
      await answer('ok').expect(400);
      const answered = (
        await answer('Hablamos con el conductor y te devolvemos la diferencia').expect(200)
      ).body as MyProblemReport;
      expect(answered).toMatchObject({ status: 'resolved' });
      expect((await answer('Otra vez más').expect(409)).body.error.reason).toBe('RELOAD_AND_RETRY');
      expect(await problems()).toEqual([]);
      expect((await problems('resolved')).map((r) => r.id)).toEqual([filed.id]);
      expect(
        (await http().get(reportPath).set('Authorization', passenger.auth).expect(200)).body,
      ).toMatchObject({
        status: 'resolved',
        resolution: 'Hablamos con el conductor y te devolvemos la diferencia',
      });
      // The passenger's history shows what happened and when, never which staff member acted.
      const mine = (await http().get(reportPath).set('Authorization', passenger.auth).expect(200))
        .body as MyProblemReport;
      expect(mine.history?.map((entry) => entry.action)).toEqual(['created', 'resolved']);
      expect(mine.history?.every((entry) => entry.actorName === null)).toBe(true);

      // --- The passenger writes back (ADR-345): the report is pending again, a few times only.
      const writeBack = (body: string, auth = passenger.auth) =>
        http().post(`${reportPath}/messages`).set('Authorization', auth).send({ body });
      expect(mine).toMatchObject({ canFollowUp: true });
      expect(mine.messages.map((m) => m.fromCompany)).toEqual([true]);
      await writeBack('Sigo sin recibir la diferencia', driver.auth).expect(404);
      await writeBack('no').expect(400);
      const replied = (await writeBack('Sigo sin recibir la diferencia').expect(201))
        .body as MyProblemReport;
      expect(replied).toMatchObject({ status: 'open', canFollowUp: false });
      expect(replied.messages.map((m) => [m.fromCompany, m.body])).toEqual([
        [true, 'Hablamos con el conductor y te devolvemos la diferencia'],
        [false, 'Sigo sin recibir la diferencia'],
      ]);
      expect(replied.history?.map((entry) => entry.action)).toEqual([
        'created',
        'resolved',
        'reopened',
      ]);
      // Pending again for the line, with the whole thread; a second reply waits for the answer.
      const [pending] = await problems();
      expect(pending!.messages).toHaveLength(2);
      expect((await writeBack('Hola?').expect(409)).body.error.reason).toBe('RELOAD_AND_RETRY');
      await answer('Te lo depositamos hoy').expect(200);
      await writeBack('Gracias, espero').expect(201);
      await answer('Listo, ya está depositado').expect(200);
      // Window: seven days after the last answer.
      await db
        .update(problemReports)
        .set({ resolvedAt: new Date(Date.now() - 8 * 86_400_000) })
        .where(eq(problemReports.id, filed.id));
      expect((await writeBack('Tarde').expect(409)).body.error.reason).toBe(
        'PROBLEM_FOLLOWUP_CLOSED',
      );
      await db
        .update(problemReports)
        .set({ resolvedAt: new Date() })
        .where(eq(problemReports.id, filed.id));
      // Three replies is the limit.
      await writeBack('Una más').expect(201);
      await answer('Respondido otra vez').expect(200);
      expect((await writeBack('Cuarta').expect(409)).body.error.reason).toBe(
        'PROBLEM_FOLLOWUP_LIMIT',
      );
      const thread = (await http().get(reportPath).set('Authorization', passenger.auth).expect(200))
        .body as MyProblemReport;
      expect(thread).toMatchObject({ status: 'resolved', canFollowUp: false });
      expect(thread.messages).toHaveLength(7);
      expect(thread.resolution).toBe('Respondido otra vez');

      // --- Official fare (ADR-060): platform staff set it, the search and the line's page compare.
      const officialPath = '/api/v1/admin/official-fares';
      const setOfficial = (amount: string, stopIds = [turmero.id, centro.id], auth = admin.auth) =>
        http()
          .put(officialPath)
          .set('Authorization', auth)
          .send({ stopIds, mode: route.mode, amount, note: 'Ordenanza de la alcaldía' });
      await setOfficial('0.40', undefined, owner.auth).expect(403);
      await setOfficial('0.40', [centro.id, centro.id]).expect(400);
      await setOfficial('0', undefined).expect(400);
      const official = (await setOfficial('0.40').expect(200)).body as OfficialFare;
      expect(official).toMatchObject({ amount: '0.40', mode: route.mode });
      // The same stretch in the other order updates it instead of adding another one.
      expect(
        ((await setOfficial('0.45', [centro.id, turmero.id]).expect(200)).body as OfficialFare).id,
      ).toBe(official.id);
      const listed = (await http().get(officialPath).set('Authorization', admin.auth).expect(200))
        .body as OfficialFare[];
      expect(listed.filter((f) => f.id === official.id)).toHaveLength(1);
      const departureNow = async () =>
        (
          (
            await http()
              .get(`/api/v1/search/departures?from=${centro.id}&to=${turmero.id}&date=${today}`)
              .expect(200)
          ).body as Departure[]
        ).find((d) => d.scheduleId === scheduleId)!;
      // The line charges 0.50, above the official 0.45 (rounding of a cent aside).
      expect(await departureNow()).toMatchObject({ officialFare: '0.45', aboveOfficialFare: true });
      const routeNow = async () =>
        (await http().get(`${org}/routes/${route.id}`).set('Authorization', owner.auth).expect(200))
          .body as Route;
      expect((await routeNow()).officialFares).toEqual([
        { fromStopId: centro.id, toStopId: turmero.id, amount: '0.45', above: true },
      ]);
      const above = async () =>
        (await http().get(`${officialPath}/above`).set('Authorization', admin.auth).expect(200))
          .body as OfficialFareViolation[];
      expect((await above()).find((v) => v.route.id === route.id)).toMatchObject({
        fare: { amount: '0.50', currency: 'USD' },
        fareUsd: '0.50',
        officialAmount: '0.45',
      });
      // At or one cent over the official fare is not "above"; with no official fare, nothing shows.
      await setOfficial('0.50').expect(200);
      expect(await departureNow()).toMatchObject({
        officialFare: '0.50',
        aboveOfficialFare: false,
      });
      expect((await above()).some((v) => v.route.id === route.id)).toBe(false);
      await http()
        .delete(`${officialPath}/${official.id}`)
        .set('Authorization', owner.auth)
        .expect(403);
      await http()
        .delete(`${officialPath}/${official.id}`)
        .set('Authorization', admin.auth)
        .expect(204);
      expect(await departureNow()).toMatchObject({ officialFare: null, aboveOfficialFare: false });
      expect((await routeNow()).officialFares).toEqual([]);
    },
  );
});
