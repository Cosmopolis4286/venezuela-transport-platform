import { ROUTE_STATES } from '@vtp/shared-types';
import { randomInt, randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import type {
  AuthResponse,
  Departure,
  Journey,
  OrganizationMembershipSummary,
  OtpChallengeResponse,
  ReceivedInvitation,
  Route,
  RouteDayStatus,
  RouteGeometry,
  RouteSummary,
  Stop,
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

const uniqueRif = () => `J-${randomInt(10_000_000, 99_999_999)}-${randomInt(0, 9)}`;

describe.runIf(expectDatabase)('Transport network (e2e)', () => {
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

  const signIn = async (email = `net-e2e-${randomUUID()}@example.com`) => {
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

  const makeReviewer = async (userId: string) => {
    await app
      .get(DatabaseService)
      .db.update(users)
      .set({ platformRole: 'reviewer' })
      .where(eq(users.id, userId));
  };

  const createOrganization = async (auth: string, type: string) =>
    (
      await http()
        .post('/api/v1/organizations')
        .set('Authorization', auth)
        .send({ type, legalName: `Expresos Red ${run}`, rif: uniqueRif() })
        .expect(201)
    ).body as OrganizationMembershipSummary;

  it('publishes a route with fares and schedules and finds its departures', async () => {
    // --- Stop catalog (platform staff) -------------------------------------------------------
    const reviewer = await signIn();
    await makeReviewer(reviewer.user.id);
    const owner = await signIn();
    const createStop = (auth: string, body: object) =>
      http().post('/api/v1/admin/stops').set('Authorization', auth).send(body);
    await createStop(owner.auth, { kind: 'terminal', name: 'X', city: 'Y', state: 'Z' }).expect(
      403,
    );

    const stop = async (kind: string, name: string, city: string, state: string, extra = {}) =>
      (
        await createStop(reviewer.auth, {
          kind,
          name: `${name} ${run}`,
          city,
          state,
          ...extra,
        }).expect(201)
      ).body as Stop;
    const caracas = await stop('terminal', 'Terminal La Bandera', 'Caracas', 'Distrito Capital', {
      latitude: 10.4806,
      longitude: -66.9036,
    });
    expect(caracas).toMatchObject({ latitude: 10.4806, longitude: -66.9036, active: true });
    const valencia = await stop('stop', 'Parada Big Low', 'Valencia', 'Carabobo');
    const maracaibo = await stop('terminal', 'Terminal de Maracaibo', 'Maracaibo', 'Zulia');
    const closed = await stop('stop', 'Parada Cerrada', 'Tinaquillo', 'Cojedes', { active: false });

    await createStop(reviewer.auth, {
      kind: 'terminal',
      name: `terminal la bandera ${run}`,
      city: 'CARACAS',
      state: 'Distrito Capital',
    }).expect(409);
    await createStop(reviewer.auth, {
      kind: 'stop',
      name: `Sin longitud ${run}`,
      city: 'Coro',
      state: 'Falcón',
      latitude: 11.4,
    }).expect(400);

    const found = (await http().get('/api/v1/stops').query({ q: run }).expect(200)).body as Stop[];
    expect(found.map((s) => s.id).sort()).toEqual([caracas.id, valencia.id, maracaibo.id].sort());
    // An embarcadero is a stop kind of its own, for the river routes (ADR-203).
    const dockName = `Embarcadero ${randomUUID().slice(0, 8)}`;
    const dock = (
      await createStop(reviewer.auth, {
        kind: 'dock',
        name: dockName,
        city: 'Casacoima',
        state: 'Delta Amacuro',
      }).expect(201)
    ).body as Stop;
    expect(dock.kind).toBe('dock');
    const dockSearch = (await http().get('/api/v1/stops').query({ q: dockName }).expect(200))
      .body as Stop[];
    expect(dockSearch.map((s) => s.id)).toEqual([dock.id]);
    const staffView = (
      await http().get('/api/v1/admin/stops').query({ q: run }).set('Authorization', reviewer.auth)
    ).body as Stop[];
    expect(staffView.map((s) => s.id)).toContain(closed.id);
    const moved = await http()
      .patch(`/api/v1/admin/stops/${valencia.id}`)
      .set('Authorization', reviewer.auth)
      .send({ address: 'Autopista Regional del Centro' })
      .expect(200);
    expect(moved.body).toMatchObject({
      name: valencia.name,
      address: 'Autopista Regional del Centro',
    });

    // --- Route (bus company) -----------------------------------------------------------------
    const { organization } = await createOrganization(owner.auth, 'bus_company');
    const routesUrl = `/api/v1/organizations/${organization.id}/routes`;
    const createRoute = (body: object) =>
      http().post(routesUrl).set('Authorization', owner.auth).send(body);
    const stopsList = (...pairs: [Stop, number][]) =>
      pairs.map(([s, minutes]) => ({ stopId: s.id, minutesFromOrigin: minutes }));

    await createRoute({ name: 'Mala', stops: stopsList([caracas, 10], [maracaibo, 600]) }).expect(
      400,
    );
    await createRoute({ name: 'Mala', stops: stopsList([caracas, 0], [valencia, 0]) }).expect(400);
    await createRoute({ name: 'Mala', stops: stopsList([caracas, 0], [caracas, 60]) }).expect(400);
    await createRoute({ name: 'Mala', stops: stopsList([caracas, 0], [closed, 60]) }).expect(400);

    const route = (
      await createRoute({
        name: 'Caracas – Maracaibo',
        stops: stopsList([caracas, 0], [valencia, 120], [maracaibo, 600]),
      }).expect(201)
    ).body as Route;
    expect(route).toMatchObject({ status: 'draft', mode: 'bus' });
    // A bus company runs buses only (ADR-028).
    expect(
      (
        await createRoute({
          name: 'En taxi',
          mode: 'car',
          stops: stopsList([caracas, 0], [maracaibo, 600]),
        }).expect(409)
      ).body.error.reason,
    ).toBe('TRANSPORT_MODE_NOT_ALLOWED');
    // ...and also boats (ADR-179), but only while an administrator has river transport on.
    const boatRoute = (body: object = {}) =>
      createRoute({
        name: 'Lancha Caracas – Maracaibo',
        mode: 'boat',
        stops: stopsList([caracas, 0], [maracaibo, 90]),
        ...body,
      });
    const boatVehicle = (plate: string) =>
      http()
        .post(`/api/v1/organizations/${organization.id}/vehicles`)
        .set('Authorization', owner.auth)
        .send({ plate, mode: 'boat' });
    const riverSwitch = (enabled: boolean) =>
      http()
        .put('/api/v1/admin/river-transport')
        .set('Authorization', reviewer.auth)
        .send({ enabled });
    await riverSwitch(false).expect(200);
    expect((await http().get('/api/v1/river-transport').expect(200)).body).toEqual({
      enabled: false,
    });
    expect((await boatRoute().expect(409)).body.error.reason).toBe('RIVER_TRANSPORT_DISABLED');
    expect((await boatVehicle('LN100AB').expect(409)).body.error.reason).toBe(
      'RIVER_TRANSPORT_DISABLED',
    );
    // Only platform staff can flip the switch.
    await http()
      .put('/api/v1/admin/river-transport')
      .set('Authorization', owner.auth)
      .send({ enabled: true })
      .expect(403);

    await riverSwitch(true).expect(200);
    expect((await http().get('/api/v1/river-transport').expect(200)).body).toEqual({
      enabled: true,
    });
    const boat = (await boatRoute().expect(201)).body as Route;
    expect(boat.mode).toBe('boat');
    // Capacity is a seat count, with no seat map.
    await http()
      .post(`${routesUrl}/${boat.id}/schedules`)
      .set('Authorization', owner.auth)
      .send({
        departureTime: '06:30',
        daysOfWeek: [1, 2, 3, 4, 5],
        validFrom: addDays(todayInVenezuela(), 1),
        serviceClass: 'executive',
        seats: 12,
      })
      .expect(201);
    expect((await boatVehicle(`LN${randomInt(100, 999)}AB`).expect(201)).body.mode).toBe('boat');
    // Back to the default for the other tests.
    await riverSwitch(false).expect(200);
    expect(route.stops.map((s) => [s.stop.city, s.minutesFromOrigin])).toEqual([
      ['Caracas', 0],
      ['Valencia', 120],
      ['Maracaibo', 600],
    ]);
    const routeUrl = `${routesUrl}/${route.id}`;

    // Terminals do not run routes; strangers do not see them; drivers can read, not edit.
    const terminalOwner = await signIn();
    const terminal = await createOrganization(terminalOwner.auth, 'terminal');
    await http()
      .post(`/api/v1/organizations/${terminal.organization.id}/routes`)
      .set('Authorization', terminalOwner.auth)
      .send({ name: 'Terminal a Valencia', stops: stopsList([caracas, 0], [valencia, 60]) })
      .expect(409);
    await http().get(routeUrl).set('Authorization', terminalOwner.auth).expect(404);

    const driver = await signIn();
    await http()
      .post(`/api/v1/organizations/${organization.id}/invitations`)
      .set('Authorization', owner.auth)
      .send({ contactKind: 'email', destination: driver.email, role: 'driver' })
      .expect(201);
    const [invitation] = (
      await http().get('/api/v1/me/invitations').set('Authorization', driver.auth).expect(200)
    ).body as ReceivedInvitation[];
    await http()
      .post(`/api/v1/me/invitations/${invitation!.id}/accept`)
      .set('Authorization', driver.auth)
      .expect(204);
    const listed = (await http().get(routesUrl).set('Authorization', driver.auth).expect(200))
      .body as RouteSummary[];
    expect(listed).toEqual([
      expect.objectContaining({
        id: route.id,
        mode: 'bus',
        stopCount: 3,
        scheduleCount: 0,
        origin: expect.objectContaining({ id: caracas.id }),
        destination: expect.objectContaining({ id: maracaibo.id }),
      }),
      // The boat route created above (listed by name).
      expect.objectContaining({ id: boat.id, mode: 'boat', stopCount: 2, scheduleCount: 1 }),
    ]);
    await http()
      .post(`${routeUrl}/schedules`)
      .set('Authorization', driver.auth)
      .send({})
      .expect(403);

    // --- Fares and schedules -----------------------------------------------------------------
    const fares = (body: object) =>
      http().put(`${routeUrl}/fares`).set('Authorization', owner.auth).send(body);
    await fares({
      fares: [{ fromStopId: maracaibo.id, toStopId: caracas.id, amount: '30', currency: 'USD' }],
    }).expect(400);
    await fares({
      fares: [{ fromStopId: caracas.id, toStopId: maracaibo.id, amount: '-1', currency: 'USD' }],
    }).expect(400);
    const priced = (
      await fares({
        fares: [
          { fromStopId: valencia.id, toStopId: maracaibo.id, amount: '22.5', currency: 'USD' },
          { fromStopId: caracas.id, toStopId: maracaibo.id, amount: '30.00', currency: 'USD' },
          { fromStopId: caracas.id, toStopId: valencia.id, amount: '900', currency: 'VES' },
        ],
      }).expect(200)
    ).body as Route;
    expect(priced.fares.map((f) => `${f.amount} ${f.currency}`)).toEqual([
      '900.00 VES',
      '30.00 USD',
      '22.50 USD',
    ]);

    const status = (value: string) =>
      http().post(`${routeUrl}/status`).set('Authorization', owner.auth).send({ status: value });
    await status('active').expect(409); // no schedule yet

    const tomorrow = addDays(todayInVenezuela(), 1);
    const schedule = (body: object) =>
      http().post(`${routeUrl}/schedules`).set('Authorization', owner.auth).send(body);
    await schedule({
      departureTime: '25:00',
      daysOfWeek: [1],
      validFrom: tomorrow,
      serviceClass: 'executive',
      seats: 40,
    }).expect(400);
    await schedule({
      departureTime: '22:00',
      daysOfWeek: [1],
      validFrom: tomorrow,
      validUntil: todayInVenezuela(),
      serviceClass: 'executive',
      seats: 40,
    }).expect(400);
    const scheduled = (
      await schedule({
        departureTime: '22:00',
        daysOfWeek: [6, 0, 1, 2, 3, 4, 5],
        validFrom: tomorrow,
        serviceClass: 'sleeper',
        // What the line promises (ADR-282): known ones only, once each, in the canonical order.
        amenities: ['wifi', 'air_conditioning', 'wifi'],
        seats: 36,
      }).expect(201)
    ).body as Route;
    expect(scheduled.schedules).toEqual([
      expect.objectContaining({
        departureTime: '22:00',
        daysOfWeek: [0, 1, 2, 3, 4, 5, 6],
        validUntil: null,
        amenities: ['air_conditioning', 'wifi'],
        active: true,
      }),
    ]);
    await schedule({
      departureTime: '23:00',
      daysOfWeek: [1],
      validFrom: tomorrow,
      serviceClass: 'comfort',
      amenities: ['jacuzzi'],
      seats: 40,
    }).expect(400);
    const morning = (
      await schedule({
        departureTime: '07:15',
        daysOfWeek: [0, 1, 2, 3, 4, 5, 6],
        validFrom: tomorrow,
        serviceClass: 'standard',
        seats: 42,
        active: false,
      }).expect(201)
    ).body as Route;
    const morningId = morning.schedules.find((s) => s.departureTime === '07:15')!.id;
    expect(morning.schedules.find((s) => s.id === morningId)!.amenities).toEqual([]);
    // Replace, keep (a PATCH without them) and clear.
    const patchMorning = (body: object) =>
      http()
        .patch(`${routeUrl}/schedules/${morningId}`)
        .set('Authorization', owner.auth)
        .send(body);
    const amenitiesOfMorning = (route: Route) =>
      route.schedules.find((s) => s.id === morningId)!.amenities;
    expect(
      amenitiesOfMorning((await patchMorning({ amenities: ['water'] }).expect(200)).body),
    ).toEqual(['water']);
    expect(amenitiesOfMorning((await patchMorning({ active: false }).expect(200)).body)).toEqual([
      'water',
    ]);
    expect(amenitiesOfMorning((await patchMorning({ amenities: [] }).expect(200)).body)).toEqual(
      [],
    );
    await patchMorning({ amenities: ['jacuzzi'] }).expect(400);

    await status('active').expect(409); // organization still pending review
    await makeReviewer(reviewer.user.id);
    await http()
      .post(`/api/v1/admin/organizations/${organization.id}/review`)
      .set('Authorization', reviewer.auth)
      .send({ decision: 'approve' })
      .expect(200);
    expect(((await status('active').expect(200)).body as Route).status).toBe('active');

    // The line the route follows (ADR-301): loaded from a GPX file, public once published.
    const geometryUrl = `${routeUrl}/geometry`;
    const track = (...points: [number, number][]) =>
      Buffer.from(
        `<gpx><trk><trkseg>${points.map(([lat, lng]) => `<trkpt lat="${lat}" lon="${lng}"/>`).join('')}</trkseg></trk></gpx>`,
      );
    const putTrack = (file: Buffer) =>
      http().put(geometryUrl).set('Authorization', owner.auth).attach('file', file, 'ruta.gpx');
    expect(
      (await putTrack(Buffer.from('esto no es un trazado')).expect(409)).body.error.reason,
    ).toBe('ROUTE_GEOMETRY_INVALID');
    // Latitude and longitude swapped: caught before it is drawn in the ocean.
    await putTrack(track([-66.9, 10.48], [-67.9, 10.2])).expect(409);
    await http().put(geometryUrl).set('Authorization', owner.auth).expect(409);
    const loaded = (
      await putTrack(track([10.48, -66.9], [10.2, -67.9], [10.16, -68.0])).expect(200)
    ).body as RouteGeometry;
    expect(loaded.points).toEqual([
      [10.48, -66.9],
      [10.2, -67.9],
      [10.16, -68.0],
    ]);
    expect(loaded.lengthKm).toBeGreaterThan(100);
    const publicLine = (await http().get(`/api/v1/catalog/routes/${route.id}/geometry`).expect(200))
      .body as RouteGeometry;
    expect(publicLine.points).toHaveLength(3);
    await http().get(geometryUrl).set('Authorization', owner.auth).expect(200);
    await http().get(geometryUrl).expect(401);
    await http().delete(geometryUrl).set('Authorization', owner.auth).expect(204);

    // Is it running today? (ADR-309): public, for a published route.
    const dayStatus = (await http().get(`/api/v1/catalog/routes/${route.id}/status`).expect(200))
      .body as RouteDayStatus;
    expect(dayStatus.routeId).toBe(route.id);
    expect(ROUTE_STATES).toContain(dayStatus.state);
    expect(dayStatus.notice).toBeNull();
    await http().get(`/api/v1/catalog/routes/${randomUUID()}/status`).expect(404);
    expect(
      (
        (await http().get(`/api/v1/catalog/routes/${route.id}/geometry`).expect(200))
          .body as RouteGeometry
      ).points,
    ).toEqual([]);
    await status('draft').expect(409);

    // --- Public search -----------------------------------------------------------------------
    const search = (from: Stop, to: Stop, date: string) =>
      http().get('/api/v1/search/departures').query({ from: from.id, to: to.id, date });
    const direct = (await search(caracas, maracaibo, tomorrow).expect(200)).body as Departure[];
    expect(direct).toEqual([
      expect.objectContaining({
        serviceDate: tomorrow,
        departsAt: `${tomorrow}T22:00:00-04:00`,
        arrivesAt: `${addDays(tomorrow, 1)}T08:00:00-04:00`,
        durationMinutes: 600,
        serviceClass: 'sleeper',
        amenities: ['air_conditioning', 'wifi'],
        seats: 36,
        fare: { amount: '30.00', currency: 'USD' },
        operator: expect.objectContaining({ id: organization.id }),
        route: { id: route.id, name: 'Caracas – Maracaibo' },
        mode: 'bus',
        // The app tells long trips from short ones of a zone by this.
        scope: 'interurban',
      }),
    ]);
    // --- Empty search (ADR-156): the day after the last empty one with departures is suggested.
    const today = todayInVenezuela();
    const nextDay = async (from: Stop, to: Stop, date: string) =>
      (
        await http()
          .get('/api/v1/search/next-departure')
          .query({ from: from.id, to: to.id, date })
          .expect(200)
      ).body as { date: string | null };
    // The line starts tomorrow: from today the next day with a departure is tomorrow.
    expect(await nextDay(caracas, maracaibo, today)).toEqual({ date: tomorrow });
    // Between stops nobody serves there is nothing to suggest.
    expect(await nextDay(maracaibo, caracas, today)).toEqual({ date: null });
    await http()
      .get('/api/v1/search/next-departure')
      .query({ from: caracas.id, to: caracas.id, date: today })
      .expect(400);
    // --- One change (ADR-141): Caracas → Valencia on the first line, Valencia → Barquisimeto on a
    // second one, joined when there is time to change vehicles.
    const barquisimeto = await stop('stop', 'Parada Centro', 'Barquisimeto', 'Lara');
    const second = (
      await createRoute({
        name: 'Valencia – Barquisimeto',
        stops: stopsList([valencia, 0], [barquisimeto, 150]),
      }).expect(201)
    ).body as Route;
    const secondUrl = `${routesUrl}/${second.id}`;
    await http()
      .put(`${secondUrl}/fares`)
      .set('Authorization', owner.auth)
      .send({
        fares: [
          { fromStopId: valencia.id, toStopId: barquisimeto.id, amount: '8', currency: 'USD' },
        ],
      })
      .expect(200);
    await http()
      .post(`${secondUrl}/schedules`)
      .set('Authorization', owner.auth)
      .send({
        departureTime: '03:00',
        daysOfWeek: [0, 1, 2, 3, 4, 5, 6],
        validFrom: tomorrow,
        serviceClass: 'standard',
        seats: 40,
      })
      .expect(201);
    await http()
      .post(`${secondUrl}/status`)
      .set('Authorization', owner.auth)
      .send({ status: 'active' })
      .expect(200);
    const journeys = (
      await http()
        .get('/api/v1/search/journeys')
        .query({ from: caracas.id, to: barquisimeto.id, date: tomorrow })
        .expect(200)
    ).body as Journey[];
    expect(journeys).toHaveLength(1);
    expect(journeys[0]).toMatchObject({
      transfer: expect.objectContaining({ id: valencia.id }),
      // Leaves Caracas 22:00, reaches Valencia 00:00 (next day), the second line leaves 03:00.
      waitMinutes: 180,
      departsAt: `${tomorrow}T22:00:00-04:00`,
      arrivesAt: `${addDays(tomorrow, 1)}T05:30:00-04:00`,
      sameOperator: true,
    });
    expect(journeys[0]!.legs.map((l) => l.route.id)).toEqual([route.id, second.id]);
    expect(journeys[0]!.changes).toEqual([
      expect.objectContaining({
        at: expect.objectContaining({ id: valencia.id }),
        to: expect.objectContaining({ id: valencia.id }),
        walkMeters: 0,
        waitMinutes: 180,
      }),
    ]);
    // --- Two changes (ADR-149): a third line leaves Barquisimeto for Mérida; no single change
    // reaches Mérida from Caracas, so the middle leg Valencia → Barquisimeto is tried.
    const merida = await stop('stop', 'Terminal Mérida', 'Mérida', 'Mérida');
    const third = (
      await createRoute({
        name: 'Barquisimeto – Mérida',
        stops: stopsList([barquisimeto, 0], [merida, 240]),
      }).expect(201)
    ).body as Route;
    const thirdUrl = `${routesUrl}/${third.id}`;
    await http()
      .put(`${thirdUrl}/fares`)
      .set('Authorization', owner.auth)
      .send({
        fares: [
          { fromStopId: barquisimeto.id, toStopId: merida.id, amount: '12', currency: 'USD' },
        ],
      })
      .expect(200);
    await http()
      .post(`${thirdUrl}/schedules`)
      .set('Authorization', owner.auth)
      .send({
        departureTime: '08:00',
        daysOfWeek: [0, 1, 2, 3, 4, 5, 6],
        validFrom: tomorrow,
        serviceClass: 'standard',
        seats: 40,
      })
      .expect(201);
    await http()
      .post(`${thirdUrl}/status`)
      .set('Authorization', owner.auth)
      .send({ status: 'active' })
      .expect(200);
    const twoChanges = (
      await http()
        .get('/api/v1/search/journeys')
        .query({ from: caracas.id, to: merida.id, date: tomorrow })
        .expect(200)
    ).body as Journey[];
    expect(twoChanges).toHaveLength(1);
    expect(twoChanges[0]!.legs.map((l) => l.route.id)).toEqual([route.id, second.id, third.id]);
    expect(twoChanges[0]!.changes.map((c) => c.at.id)).toEqual([valencia.id, barquisimeto.id]);
    expect(twoChanges[0]).toMatchObject({
      departsAt: `${tomorrow}T22:00:00-04:00`,
      sameOperator: true,
    });
    // No change needed or possible: the direct pair has no journeys, equal stops are refused.
    expect(
      (
        await http()
          .get('/api/v1/search/journeys')
          .query({ from: caracas.id, to: valencia.id, date: tomorrow })
          .expect(200)
      ).body,
    ).toEqual([]);
    await http()
      .get('/api/v1/search/journeys')
      .query({ from: caracas.id, to: caracas.id, date: tomorrow })
      .expect(400);

    // --- Change between nearby stops (ADR-144): the first line arrives at one stop and the second
    // leaves from another, 300 m away, so the passenger walks.
    const vlcSur = await stop('stop', 'Parada Valencia Sur', 'Valencia', 'Carabobo', {
      latitude: 10.16,
      longitude: -68,
    });
    const vlcNorte = await stop('stop', 'Parada Valencia Norte', 'Valencia', 'Carabobo', {
      latitude: 10.1627,
      longitude: -68,
    });
    const vlcLejos = await stop('stop', 'Parada Valencia Lejana', 'Valencia', 'Carabobo', {
      latitude: 10.18,
      longitude: -68,
    });
    const cabudare = await stop('stop', 'Parada Cabudare', 'Cabudare', 'Lara');
    const publish = async (
      name: string,
      list: [Stop, number][],
      fare: [Stop, Stop],
      time: string,
    ) => {
      const created = (await createRoute({ name, stops: stopsList(...list) }).expect(201))
        .body as Route;
      const url = `${routesUrl}/${created.id}`;
      await http()
        .put(`${url}/fares`)
        .set('Authorization', owner.auth)
        .send({
          fares: [{ fromStopId: fare[0].id, toStopId: fare[1].id, amount: '5', currency: 'USD' }],
        })
        .expect(200);
      await http()
        .post(`${url}/schedules`)
        .set('Authorization', owner.auth)
        .send({
          departureTime: time,
          daysOfWeek: [0, 1, 2, 3, 4, 5, 6],
          validFrom: tomorrow,
          serviceClass: 'standard',
          seats: 40,
        })
        .expect(201);
      await http()
        .post(`${url}/status`)
        .set('Authorization', owner.auth)
        .send({ status: 'active' })
        .expect(200);
      return created;
    };
    // Caracas 20:00 → Valencia Sur 21:30; Valencia Norte → Cabudare 23:00 (and a far stop at 23:30).
    await publish(
      'Caracas – Valencia Sur',
      [
        [caracas, 0],
        [vlcSur, 90],
      ],
      [caracas, vlcSur],
      '20:00',
    );
    await publish(
      'Valencia Norte – Cabudare',
      [
        [vlcNorte, 0],
        [cabudare, 60],
      ],
      [vlcNorte, cabudare],
      '23:00',
    );
    await publish(
      'Valencia Lejana – Cabudare',
      [
        [vlcLejos, 0],
        [cabudare, 60],
      ],
      [vlcLejos, cabudare],
      '23:30',
    );
    const walking = (
      await http()
        .get('/api/v1/search/journeys')
        .query({ from: caracas.id, to: cabudare.id, date: tomorrow })
        .expect(200)
    ).body as Journey[];
    expect(walking).toHaveLength(1);
    expect(walking[0]).toMatchObject({
      transfer: expect.objectContaining({ id: vlcSur.id }),
      transferTo: expect.objectContaining({ id: vlcNorte.id }),
      walkMeters: expect.any(Number),
      waitMinutes: 90,
    });
    expect(walking[0]!.walkMeters).toBeGreaterThan(250);
    expect(walking[0]!.walkMeters).toBeLessThan(350);
    // The same-stop journey of before still has no walk.
    expect(journeys[0]).toMatchObject({ walkMeters: 0 });

    // Filtering by kind of vehicle.
    const byMode = (mode: string) =>
      http()
        .get('/api/v1/search/departures')
        .query({ from: caracas.id, to: maracaibo.id, date: tomorrow, mode });
    expect((await byMode('bus').expect(200)).body).toHaveLength(1);
    expect((await byMode('motorcycle').expect(200)).body).toEqual([]);
    await byMode('plane').expect(400);
    // Valencia is reached at midnight: that service belongs to the previous day's departure.
    const fromValencia = (await search(valencia, maracaibo, addDays(tomorrow, 1)).expect(200))
      .body as Departure[];
    expect(fromValencia).toEqual([
      expect.objectContaining({
        serviceDate: tomorrow,
        departsAt: `${addDays(tomorrow, 1)}T00:00:00-04:00`,
        fare: { amount: '22.50', currency: 'USD' },
      }),
    ]);
    expect((await search(valencia, maracaibo, tomorrow).expect(200)).body).toEqual([]);
    expect((await search(maracaibo, caracas, tomorrow).expect(200)).body).toEqual([]);
    await search(caracas, caracas, tomorrow).expect(400);
    await search(caracas, maracaibo, addDays(todayInVenezuela(), -1)).expect(400);

    // Enabling the morning schedule adds a departure.
    await http()
      .patch(`${routeUrl}/schedules/${morningId}`)
      .set('Authorization', owner.auth)
      .send({ active: true })
      .expect(200);
    const both = (await search(caracas, maracaibo, tomorrow).expect(200)).body as Departure[];
    expect(both.map((d) => d.departsAt.slice(11, 16))).toEqual(['07:15', '22:00']);

    // --- Editing ----------------------------------------------------------------------------
    // Dropping Valencia drops the fares that used it.
    const shortened = (
      await http()
        .patch(routeUrl)
        .set('Authorization', owner.auth)
        .send({ stops: stopsList([caracas, 0], [maracaibo, 570]) })
        .expect(200)
    ).body as Route;
    expect(shortened.fares).toEqual([
      { fromStopId: caracas.id, toStopId: maracaibo.id, amount: '30.00', currency: 'USD' },
    ]);
    await http()
      .delete(`${routeUrl}/schedules/${morningId}`)
      .set('Authorization', owner.auth)
      .expect(200);

    await http().delete(routeUrl).set('Authorization', owner.auth).expect(409);
    await status('inactive').expect(200);
    expect((await search(caracas, maracaibo, tomorrow).expect(200)).body).toEqual([]);

    const draft = (
      await createRoute({
        name: 'Borrador',
        stops: stopsList([valencia, 0], [maracaibo, 480]),
      }).expect(201)
    ).body as Route;
    await http().delete(`${routesUrl}/${draft.id}`).set('Authorization', owner.auth).expect(204);
  });
});
