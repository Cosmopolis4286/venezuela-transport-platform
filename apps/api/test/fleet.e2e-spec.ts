import { randomInt, randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import {
  presetLayout,
  type AuthResponse,
  type FleetSummary,
  type FleetVehicle,
  type OutOfServiceReport,
  type VehicleImportResult,
  type OrganizationMembershipSummary,
  type OtpChallengeResponse,
  type Route,
  type SeatLayout,
  type Stop,
} from '@vtp/shared-types';
import { eq } from 'drizzle-orm';
import request from 'supertest';
import { DatabaseService } from '../src/database/database.service.js';
import { users } from '../src/modules/identity/identity.schema.js';
import { organizations } from '../src/modules/organizations/organizations.schema.js';
import type { OtpMessage, OtpSender } from '../src/modules/identity/otp/otp-sender.js';
import { todayInVenezuela } from '../src/modules/network/departures.js';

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

describe.runIf(expectDatabase)('Seat layouts (e2e)', () => {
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

  const signIn = async (email = `fleet-e2e-${randomUUID()}@example.com`) => {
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

  const organization = async (auth: string, type: string) =>
    (
      (
        await http()
          .post('/api/v1/organizations')
          .set('Authorization', auth)
          .send({
            type,
            legalName: `Flota ${run}`,
            rif: `J-${randomInt(10_000_000, 99_999_999)}-${randomInt(0, 9)}`,
          })
          .expect(201)
      ).body as OrganizationMembershipSummary
    ).organization;

  it('manages seat layouts and ties schedule capacity to them', async () => {
    const owner = await signIn();
    const company = await organization(owner.auth, 'bus_company');
    const layoutsUrl = `/api/v1/organizations/${company.id}/seat-layouts`;
    const post = (body: object) =>
      http().post(layoutsUrl).set('Authorization', owner.auth).send(body);

    // Validation: shape (DTO) and the layout as a whole (shared rules, Spanish message).
    await post({ name: 'X' }).expect(400);
    const clash = await post({
      name: 'Choque',
      decks: 1,
      rows: 2,
      columns: 3,
      seats: [
        { number: '1', deck: 0, row: 0, column: 0 },
        { number: '2', deck: 0, row: 0, column: 0 },
      ],
    }).expect(400);
    expect(clash.body.error.message).toBe('Hay dos puestos en la misma casilla.');
    await post({
      name: 'Fuera',
      decks: 1,
      rows: 2,
      columns: 3,
      seats: [{ number: '1', deck: 0, row: 5, column: 0 }],
    }).expect(400);

    const sleeper = (await post(presetLayout('sleeper_2_1')).expect(201)).body as SeatLayout;
    expect(sleeper).toMatchObject({ name: 'Buscama 2-1', capacity: 30, scheduleCount: 0 });
    const coach = (await post({ ...presetLayout('coach_2_2'), name: 'Coach' }).expect(201))
      .body as SeatLayout;
    expect(coach.capacity).toBe(44);

    // The shape of the vehicle and the driver's cell are kept (ADR-344); a bad one is refused.
    expect(sleeper).toMatchObject({ body: 'bus', driver: null });
    // In another company, so this company's list below stays as the test expects.
    const shapes = await organization(owner.auth, 'bus_company');
    const postShape = (body: object) =>
      http()
        .post(`/api/v1/organizations/${shapes.id}/seat-layouts`)
        .set('Authorization', owner.auth)
        .send(body);
    const carMap = (await postShape({ ...presetLayout('car_4'), name: 'Carro 4' }).expect(201))
      .body as SeatLayout;
    expect(carMap).toMatchObject({ body: 'car', driver: { row: 0, column: 0 }, capacity: 4 });
    const van = (await postShape({ ...presetLayout('van_15'), name: 'Van 15' }).expect(201))
      .body as SeatLayout;
    expect(van).toMatchObject({ body: 'van', capacity: 15 });
    expect(
      (
        await postShape({
          ...presetLayout('car_4'),
          name: 'Mal',
          driver: { row: 1, column: 0 },
        }).expect(400)
      ).body.error.message,
    ).toMatch(/conductor/);
    await postShape({ ...presetLayout('car_4'), name: 'Mal 2', body: 'spaceship' }).expect(400);
    // An older client sends neither: the map is saved without them.
    const { body: _b, driver: _d, ...withoutShape } = presetLayout('car_4');
    expect(
      ((await postShape({ ...withoutShape, name: 'Sin forma' }).expect(201)).body as SeatLayout)
        .body,
    ).toBeNull();
    // Changing the shape keeps the seats.
    const reshaped = (
      await http()
        .patch(`/api/v1/organizations/${shapes.id}/seat-layouts/${carMap.id}`)
        .set('Authorization', owner.auth)
        .send({ body: 'suv' })
        .expect(200)
    ).body as SeatLayout;
    expect(reshaped).toMatchObject({ body: 'suv', capacity: 4 });

    // Other organizations: 404; drivers read but do not edit; terminals have no layouts.
    const stranger = await signIn();
    await http().get(`${layoutsUrl}/${sleeper.id}`).set('Authorization', stranger.auth).expect(404);
    const terminal = await organization(stranger.auth, 'terminal');
    await http()
      .post(`/api/v1/organizations/${terminal.id}/seat-layouts`)
      .set('Authorization', stranger.auth)
      .send(presetLayout('car_4'))
      .expect(409);

    // A schedule on that layout takes its capacity.
    const reviewer = await signIn();
    await app
      .get(DatabaseService)
      .db.update(users)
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
    const [from, to] = [await stop('Mérida'), await stop('Barinas')];
    const route = (
      await http()
        .post(`/api/v1/organizations/${company.id}/routes`)
        .set('Authorization', owner.auth)
        .send({
          name: 'Mérida – Barinas',
          stops: [
            { stopId: from.id, minutesFromOrigin: 0 },
            { stopId: to.id, minutesFromOrigin: 240 },
          ],
        })
        .expect(201)
    ).body as Route;
    const schedulesUrl = `/api/v1/organizations/${company.id}/routes/${route.id}/schedules`;
    const base = {
      departureTime: '07:00',
      daysOfWeek: [1, 3, 5],
      validFrom: todayInVenezuela(),
      serviceClass: 'sleeper',
    };
    await http().post(schedulesUrl).set('Authorization', owner.auth).send(base).expect(400);
    await http()
      .post(schedulesUrl)
      .set('Authorization', owner.auth)
      .send({ ...base, seatLayoutId: randomUUID() })
      .expect(404);
    const scheduled = (
      await http()
        .post(schedulesUrl)
        .set('Authorization', owner.auth)
        .send({ ...base, seats: 99, seatLayoutId: sleeper.id })
        .expect(201)
    ).body as Route;
    const schedule = scheduled.schedules[0]!;
    expect(schedule).toMatchObject({ seats: 30, seatLayoutId: sleeper.id });

    // The classes added in ADR-279 are stored like the first three; an unknown one is refused.
    for (const serviceClass of ['comfort', 'premium'] as const) {
      const changed = (
        await http()
          .patch(`${schedulesUrl}/${schedule.id}`)
          .set('Authorization', owner.auth)
          .send({ serviceClass })
          .expect(200)
      ).body as Route;
      expect(changed.schedules[0]).toMatchObject({ serviceClass });
    }
    await http()
      .patch(`${schedulesUrl}/${schedule.id}`)
      .set('Authorization', owner.auth)
      .send({ serviceClass: 'gold' })
      .expect(400);

    // Editing the layout updates the schedule; a layout in use cannot be deleted.
    const smaller = presetLayout('sleeper_2_1').seats.slice(0, 27);
    const edited = (
      await http()
        .patch(`${layoutsUrl}/${sleeper.id}`)
        .set('Authorization', owner.auth)
        .send({ seats: smaller })
        .expect(200)
    ).body as SeatLayout;
    expect(edited).toMatchObject({ capacity: 27, scheduleCount: 1, name: 'Buscama 2-1' });
    const routeAfter = (
      await http()
        .get(`/api/v1/organizations/${company.id}/routes/${route.id}`)
        .set('Authorization', owner.auth)
        .expect(200)
    ).body as Route;
    expect(routeAfter.schedules[0]!.seats).toBe(27);
    await http().delete(`${layoutsUrl}/${sleeper.id}`).set('Authorization', owner.auth).expect(409);

    // Moving the schedule to another layout, then back to a plain seat count.
    const moved = (
      await http()
        .patch(`${schedulesUrl}/${schedule.id}`)
        .set('Authorization', owner.auth)
        .send({ seatLayoutId: coach.id })
        .expect(200)
    ).body as Route;
    expect(moved.schedules[0]).toMatchObject({ seats: 44, seatLayoutId: coach.id });
    const plain = (
      await http()
        .patch(`${schedulesUrl}/${schedule.id}`)
        .set('Authorization', owner.auth)
        .send({ seatLayoutId: null, seats: 20 })
        .expect(200)
    ).body as Route;
    expect(plain.schedules[0]).toMatchObject({ seats: 20, seatLayoutId: null });
    await http().delete(`${layoutsUrl}/${sleeper.id}`).set('Authorization', owner.auth).expect(204);

    const listed = (await http().get(layoutsUrl).set('Authorization', owner.auth).expect(200))
      .body as SeatLayout[];
    expect(listed.map((l) => l.name)).toEqual(['Coach']);
  });
  it('searches and filters the fleet, counts it and shows one vehicle (ADR-195)', async () => {
    const owner = await signIn();
    const company = await organization(owner.auth, 'bus_company');
    // Marking a vehicle broken down is an operation: the organization must be active.
    await app
      .get(DatabaseService)
      .db.update(organizations)
      .set({ status: 'active' })
      .where(eq(organizations.id, company.id));
    const url = `/api/v1/organizations/${company.id}/vehicles`;
    const letters = run
      .replace(/[^a-z]/gi, 'Z')
      .toUpperCase()
      .padEnd(3, 'Z')
      .slice(0, 3);
    const create = async (plate: string, label: string) =>
      (await http().post(url).set('Authorization', owner.auth).send({ plate, label }).expect(201))
        .body as FleetVehicle;
    const first = await create(`${letters}101`, 'Unidad uno');
    const second = await create(`${letters}202`, 'Unidad dos');
    const third = await create(`${letters}303`, 'Unidad tres');

    await http()
      .put(`${url}/${second.id}/availability`)
      .set('Authorization', owner.auth)
      .send({ availability: 'breakdown', note: 'Se partió la correa' })
      .expect(200);
    await http()
      .patch(`${url}/${third.id}`)
      .set('Authorization', owner.auth)
      .send({ active: false })
      .expect(200);
    await http()
      .put(`${url}/${first.id}/documents/registration`)
      .set('Authorization', owner.auth)
      .send({ number: 'CC-1', expiresOn: '2000-01-01' })
      .expect(200);

    const ids = async (query: string) =>
      (
        (await http().get(`${url}${query}`).set('Authorization', owner.auth).expect(200))
          .body as FleetVehicle[]
      ).map((v) => v.id);

    expect(await ids('')).toEqual([first.id, second.id, third.id]);
    expect(await ids('?filter=available')).toEqual([first.id]);
    expect(await ids('?filter=unavailable')).toEqual([second.id]);
    expect(await ids('?filter=inactive')).toEqual([third.id]);
    expect(await ids('?filter=documents')).toEqual([first.id]);
    expect(await ids('?filter=no_policy')).toEqual([]);
    expect(await ids(`?q=${letters.toLowerCase()}2-0`)).toEqual([second.id]);
    expect(await ids('?q=uno')).toEqual([first.id]);
    expect(await ids('?q=uno&filter=inactive')).toEqual([]);
    await http().get(`${url}?filter=nonsense`).set('Authorization', owner.auth).expect(400);

    const summary = (
      await http().get(`${url}/summary`).set('Authorization', owner.auth).expect(200)
    ).body as FleetSummary;
    expect(summary).toEqual({
      total: 3,
      available: 1,
      breakdown: 1,
      maintenance: 0,
      inactive: 1,
      archived: 0,
      documentsExpired: 1,
      documentsExpiring: 0,
      withoutPolicy: 0,
    });

    const one = (
      await http().get(`${url}/${first.id}`).set('Authorization', owner.auth).expect(200)
    ).body as FleetVehicle;
    expect(one).toMatchObject({ id: first.id, documentAlert: 'expired' });

    // Another organization cannot read it; a made-up id is a 404.
    const stranger = await signIn();
    const other = await organization(stranger.auth, 'bus_company');
    await http()
      .get(`/api/v1/organizations/${other.id}/vehicles/${first.id}`)
      .set('Authorization', stranger.auth)
      .expect(404);
    await http().get(`${url}/${randomUUID()}`).set('Authorization', owner.auth).expect(404);
  });
  it('keeps what a unit offers passengers and refuses unknown amenities (ADR-279)', async () => {
    const owner = await signIn();
    const company = await organization(owner.auth, 'bus_company');
    await app
      .get(DatabaseService)
      .db.update(organizations)
      .set({ status: 'active' })
      .where(eq(organizations.id, company.id));
    const url = `/api/v1/organizations/${company.id}/vehicles`;
    const letters = run
      .replace(/[^a-z]/gi, 'Z')
      .toUpperCase()
      .padEnd(3, 'Z')
      .slice(0, 3);

    const bare = (
      await http()
        .post(url)
        .set('Authorization', owner.auth)
        .send({ plate: `${letters}333` })
    ).body as FleetVehicle;
    expect(bare.amenities).toEqual([]);

    // Kept once each and in the canonical order; the list replaces the previous one.
    const equipped = (
      await http()
        .post(url)
        .set('Authorization', owner.auth)
        .send({ plate: `${letters}444`, amenities: ['wifi', 'air_conditioning', 'wifi'] })
        .expect(201)
    ).body as FleetVehicle;
    expect(equipped.amenities).toEqual(['air_conditioning', 'wifi']);
    const edited = (
      await http()
        .patch(`${url}/${equipped.id}`)
        .set('Authorization', owner.auth)
        .send({ amenities: ['water'] })
        .expect(200)
    ).body as FleetVehicle;
    expect(edited.amenities).toEqual(['water']);
    // Omitting the field keeps it; an empty list clears it.
    const kept = (
      await http()
        .patch(`${url}/${equipped.id}`)
        .set('Authorization', owner.auth)
        .send({ label: 'Unidad 7' })
        .expect(200)
    ).body as FleetVehicle;
    expect(kept.amenities).toEqual(['water']);
    const cleared = (
      await http()
        .patch(`${url}/${equipped.id}`)
        .set('Authorization', owner.auth)
        .send({ amenities: [] })
        .expect(200)
    ).body as FleetVehicle;
    expect(cleared.amenities).toEqual([]);
    await http()
      .patch(`${url}/${equipped.id}`)
      .set('Authorization', owner.auth)
      .send({ amenities: ['jacuzzi'] })
      .expect(400);
  });

  it('keeps vehicle details, archives, imports a fleet and reports days out of service (ADR-196)', async () => {
    const owner = await signIn();
    const company = await organization(owner.auth, 'bus_company');
    await app
      .get(DatabaseService)
      .db.update(organizations)
      .set({ status: 'active' })
      .where(eq(organizations.id, company.id));
    const url = `/api/v1/organizations/${company.id}/vehicles`;
    const letters = run
      .replace(/[^a-z]/gi, 'Z')
      .toUpperCase()
      .padEnd(3, 'Z')
      .slice(0, 3);

    // Details: stored, trimmed, cleared, and the year is checked.
    const created = (
      await http()
        .post(url)
        .set('Authorization', owner.auth)
        .send({
          plate: `${letters}111`,
          brand: ' Encava ',
          model: 'E-610',
          color: 'Blanco',
          year: 2018,
        })
        .expect(201)
    ).body as FleetVehicle;
    expect(created).toMatchObject({
      brand: 'Encava',
      model: 'E-610',
      color: 'Blanco',
      year: 2018,
      archived: false,
    });
    await http()
      .patch(`${url}/${created.id}`)
      .set('Authorization', owner.auth)
      .send({ year: 1900 })
      .expect(400);
    const cleared = (
      await http()
        .patch(`${url}/${created.id}`)
        .set('Authorization', owner.auth)
        .send({ color: '', year: null })
        .expect(200)
    ).body as FleetVehicle;
    expect(cleared).toMatchObject({ color: null, year: null, brand: 'Encava' });

    // Archiving hides it from the list and the counters; it appears under its own filter.
    const archived = (
      await http()
        .patch(`${url}/${created.id}`)
        .set('Authorization', owner.auth)
        .send({ archived: true })
        .expect(200)
    ).body as FleetVehicle;
    expect(archived).toMatchObject({ archived: true, active: false });
    const list = async (query = '') =>
      (
        (await http().get(`${url}${query}`).set('Authorization', owner.auth).expect(200))
          .body as FleetVehicle[]
      ).map((v) => v.id);
    expect(await list()).toEqual([]);
    expect(await list('?filter=archived')).toEqual([created.id]);
    const summary = (
      await http().get(`${url}/summary`).set('Authorization', owner.auth).expect(200)
    ).body as { total: number; archived: number };
    expect(summary).toMatchObject({ total: 0, archived: 1 });
    const restored = (
      await http()
        .patch(`${url}/${created.id}`)
        .set('Authorization', owner.auth)
        .send({ archived: false, active: true })
        .expect(200)
    ).body as FleetVehicle;
    expect(restored).toMatchObject({ archived: false, active: true });

    // Import: lines are independent; repeated and invalid plates are reported in Spanish.
    const imported = (
      await http()
        .post(`${url}/import`)
        .set('Authorization', owner.auth)
        .send({
          rows: [
            { plate: `${letters}222`, label: 'Unidad 2', brand: 'Yutong', year: 2020 },
            { plate: `${letters}-222` },
            { plate: `${letters}111` },
            { plate: '!' },
            { plate: `${letters}333` },
          ],
        })
        .expect(201)
    ).body as VehicleImportResult;
    expect(imported.created).toBe(2);
    expect(imported.lines.map((l) => l.status)).toEqual([
      'created',
      'duplicate',
      'duplicate',
      'invalid',
      'created',
    ]);
    expect(imported.lines[3]!.message).toBe('La placa debe tener de 5 a 8 letras o cifras.');
    await http()
      .post(`${url}/import`)
      .set('Authorization', owner.auth)
      .send({ rows: [] })
      .expect(400);

    // Days out of service: a breakdown today shows up in this month's report.
    const [, second] = (await http().get(url).set('Authorization', owner.auth).expect(200))
      .body as FleetVehicle[];
    await http()
      .put(`${url}/${second!.id}/availability`)
      .set('Authorization', owner.auth)
      .send({ availability: 'maintenance', note: 'Cambio de aceite' })
      .expect(200);
    const report = (
      await http().get(`${url}/out-of-service`).set('Authorization', owner.auth).expect(200)
    ).body as OutOfServiceReport;
    expect(report.vehicles.map((v) => v.vehicleId)).toEqual([second!.id]);
    expect(report.vehicles[0]).toMatchObject({ stops: 1, breakdownDays: 0 });
    expect(report.elapsedDays).toBeGreaterThan(0);
    const past = (
      await http()
        .get(`${url}/out-of-service?month=2020-01`)
        .set('Authorization', owner.auth)
        .expect(200)
    ).body as OutOfServiceReport;
    expect(past).toMatchObject({ month: '2020-01', vehicles: [], totalDays: 0 });
    await http()
      .get(`${url}/out-of-service?month=enero`)
      .set('Authorization', owner.auth)
      .expect(400);
  });
});
