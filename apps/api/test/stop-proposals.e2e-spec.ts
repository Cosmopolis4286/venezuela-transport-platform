import { randomInt, randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import type {
  AdminOverview,
  AdminStopProposal,
  AuthResponse,
  PlatformRole,
  Departure,
  DriverTrip,
  Stop,
  StopProposal,
} from '@vtp/shared-types';
import { eq, sql } from 'drizzle-orm';
import request from 'supertest';
import { DatabaseService } from '../src/database/database.service.js';
import { users } from '../src/modules/identity/identity.schema.js';
import { organizations } from '../src/modules/organizations/organizations.schema.js';

const expectDatabase = process.env.E2E_EXPECT_DATABASE === 'true';
const uniqueRif = () => `J-${randomInt(10_000_000, 99_999_999)}-${randomInt(0, 9)}`;

/** A driver proposes a locality that is not in the catalog; VTP approves, merges or rejects it (ADR-320). */
describe.runIf(expectDatabase)('Stop proposals (e2e)', () => {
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

  const person = async (platformRole?: PlatformRole) => {
    const res = (
      await http()
        .post('/api/v1/auth/register')
        .send({
          email: `proposals-${randomUUID()}@example.com`,
          password: 'una frase larga de prueba',
          firstName: 'Persona',
          lastName: 'Localidades',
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

  const point = (name: string, extra: Record<string, unknown> = {}) => ({
    name: `${name} ${run}`,
    city: `Ciudad ${run}`,
    state: 'Bolívar',
    latitude: 8.0185,
    longitude: -61.8908,
    ...extra,
  });

  it(
    'a driver proposes a point on the map, VTP approves, merges or rejects, and it cannot be answered twice',
    { timeout: 60_000 },
    async () => {
      const admin = await person('admin');
      const support = await person('support');
      const outsider = await person();
      // The owner of a taxi line drives (`trips.drive`), so they may propose.
      const driver = await person();
      await http()
        .post('/api/v1/organizations')
        .set('Authorization', driver.auth)
        .send({ type: 'taxi_line', legalName: `Taxis ${run}`, rif: uniqueRif() })
        .expect(201);

      // Not a driver: no. Outside Venezuela: no.
      await http()
        .post('/api/v1/me/stop-proposals')
        .set('Authorization', outsider.auth)
        .send(point('El Palmar'))
        .expect(403);
      await http()
        .post('/api/v1/me/stop-proposals')
        .set('Authorization', driver.auth)
        .send(point('Madrid', { latitude: 40.4, longitude: -3.7 }))
        .expect(400);
      // Inside the old bounding box but in the Caribbean, off La Guajira: still not a place.
      await http()
        .post('/api/v1/me/stop-proposals')
        .set('Authorization', driver.auth)
        .send(point('Mar de La Guajira', { latitude: 11.9, longitude: -73.3 }))
        .expect(400);

      const first = (
        await http()
          .post('/api/v1/me/stop-proposals')
          .set('Authorization', driver.auth)
          .send(point('El Palmar', { note: 'Salgo el sábado' }))
          .expect(201)
      ).body as StopProposal;
      expect(first).toMatchObject({ status: 'pending', latitude: 8.0185, longitude: -61.8908 });

      // The queue shows the proposer and the point; support can read it but not decide.
      const queue = (
        await http()
          .get('/api/v1/admin/stop-proposals?status=pending')
          .set('Authorization', support.auth)
          .expect(200)
      ).body as AdminStopProposal[];
      const listed = queue.find((p) => p.id === first.id);
      expect(listed?.proposedBy.id).toBe(driver.user.id);
      // The staff home counts what waits for review; only roles that can decide see it (ADR-323).
      const home = (
        await http().get('/api/v1/admin/overview').set('Authorization', admin.auth).expect(200)
      ).body as AdminOverview;
      expect(home.queues.find((q) => q.key === 'stop_proposals')?.count).toBeGreaterThanOrEqual(1);
      const supportHome = (
        await http().get('/api/v1/admin/overview').set('Authorization', support.auth).expect(200)
      ).body as AdminOverview;
      expect(supportHome.queues.map((q) => q.key)).not.toContain('stop_proposals');
      await http()
        .post(`/api/v1/admin/stop-proposals/${first.id}/reject`)
        .set('Authorization', support.auth)
        .send({ reason: 'no' })
        .expect(403);

      // Approve: it becomes a stop at that point, with the proposed name.
      const approved = (
        await http()
          .post(`/api/v1/admin/stop-proposals/${first.id}/approve`)
          .set('Authorization', admin.auth)
          .send({})
          .expect(201)
      ).body as StopProposal;
      expect(approved.status).toBe('approved');
      expect(approved.stop).toMatchObject({ name: `El Palmar ${run}`, latitude: 8.0185 });
      const stops = (
        await http()
          .get(`/api/v1/admin/stops?q=${encodeURIComponent(`El Palmar ${run}`)}`)
          .set('Authorization', admin.auth)
          .expect(200)
      ).body as Stop[];
      expect(stops.map((s) => s.id)).toContain(approved.stop!.id);
      await http()
        .post(`/api/v1/admin/stop-proposals/${first.id}/reject`)
        .set('Authorization', admin.auth)
        .send({ reason: 'ya respondida' })
        .expect(409);

      // The same name again is refused: it exists now.
      await http()
        .post('/api/v1/me/stop-proposals')
        .set('Authorization', driver.auth)
        .send(point('El Palmar'))
        .expect(409);

      // A duplicate under another name is merged into the existing stop.
      const dup = (
        await http()
          .post('/api/v1/me/stop-proposals')
          .set('Authorization', driver.auth)
          .send(point('Palmar (por la plaza)'))
          .expect(201)
      ).body as StopProposal;
      const withNearby = (
        (
          await http()
            .get('/api/v1/admin/stop-proposals?status=pending')
            .set('Authorization', admin.auth)
            .expect(200)
        ).body as AdminStopProposal[]
      ).find((p) => p.id === dup.id);
      expect(withNearby?.nearby.map((s) => s.id)).toContain(approved.stop!.id);
      const merged = (
        await http()
          .post(`/api/v1/admin/stop-proposals/${dup.id}/merge`)
          .set('Authorization', admin.auth)
          .send({ stopId: approved.stop!.id })
          .expect(201)
      ).body as StopProposal;
      expect(merged).toMatchObject({ status: 'merged', stop: { id: approved.stop!.id } });

      // Reject needs a reason, and the driver sees it.
      const bad = (
        await http()
          .post('/api/v1/me/stop-proposals')
          .set('Authorization', driver.auth)
          .send(point('Sitio dudoso', { latitude: 7.5, longitude: -62.5 }))
          .expect(201)
      ).body as StopProposal;
      await http()
        .post(`/api/v1/admin/stop-proposals/${bad.id}/reject`)
        .set('Authorization', admin.auth)
        .send({ reason: '' })
        .expect(400);
      await http()
        .post(`/api/v1/admin/stop-proposals/${bad.id}/reject`)
        .set('Authorization', admin.auth)
        .send({ reason: 'No es una localidad con servicio' })
        .expect(201);
      const mine = (
        await http().get('/api/v1/me/stop-proposals').set('Authorization', driver.auth).expect(200)
      ).body as StopProposal[];
      expect(mine.map((p) => [p.id, p.status])).toEqual(
        expect.arrayContaining([
          [first.id, 'approved'],
          [dup.id, 'merged'],
          [bad.id, 'rejected'],
        ]),
      );
      expect(mine.find((p) => p.id === bad.id)?.reviewNote).toBe(
        'No es una localidad con servicio',
      );
    },
  );

  it('a driver has at most five proposals under review', { timeout: 60_000 }, async () => {
    const driver = await person();
    await http()
      .post('/api/v1/organizations')
      .set('Authorization', driver.auth)
      .send({ type: 'taxi_line', legalName: `Taxis tope ${run}`, rif: uniqueRif() })
      .expect(201);
    for (let i = 0; i < 5; i++) {
      await http()
        .post('/api/v1/me/stop-proposals')
        .set('Authorization', driver.auth)
        .send(point(`Tope ${i}`))
        .expect(201);
    }
    const res = await http()
      .post('/api/v1/me/stop-proposals')
      .set('Authorization', driver.auth)
      .send(point('Tope 6'))
      .expect(409);
    expect(res.body.error.reason).toBe('TOO_MANY_STOP_PROPOSALS');
  });
  it(
    'a departure to a locality in review is sold now; approving keeps it, rejecting cancels it',
    { timeout: 60_000 },
    async () => {
      const admin = await person('admin');
      const driver = await person();
      const line = (
        await http()
          .post('/api/v1/organizations')
          .set('Authorization', driver.auth)
          .send({ type: 'taxi_line', legalName: `Taxis salida ${run}`, rif: uniqueRif() })
          .expect(201)
      ).body as { organization: { id: string } };
      await app
        .get(DatabaseService)
        .db.update(organizations)
        .set({ status: 'active' })
        .where(eq(organizations.id, line.organization.id));
      const origin = (
        await http()
          .post('/api/v1/admin/stops')
          .set('Authorization', admin.auth)
          .send({
            kind: 'terminal',
            name: `Origen ${run}`,
            city: `Origen ${run}`,
            state: 'Bolívar',
            latitude: 8.35,
            longitude: -62.65,
            // Another test file may have paused the zone around these coordinates.
            zoneId: null,
          })
          .expect(201)
      ).body as Stop;
      // Tomorrow in Venezuela: a departure «today at 23:30» would already be gone late in the evening.
      const today = new Date(Date.now() - 4 * 3_600_000 + 86_400_000).toISOString().slice(0, 10);
      const publish = (proposalId: string, extra: Record<string, unknown> = {}) =>
        http()
          .post('/api/v1/me/driving/provisional-departures')
          .set('Authorization', driver.auth)
          .send({
            proposalId,
            originStopId: origin.id,
            date: today,
            departureTime: '23:30',
            seats: 3,
            price: '6.50',
            ...extra,
          });

      const propose = async (name: string) =>
        (
          await http()
            .post('/api/v1/me/stop-proposals')
            .set('Authorization', driver.auth)
            .send(point(name, { latitude: 8.0185, longitude: -61.8908 }))
            .expect(201)
        ).body as StopProposal;
      const first = await propose('Destino aprobado');
      await publish(first.id, { price: '0' }).expect(400);
      const trip = (await publish(first.id).expect(201)).body as DriverTrip;
      expect(trip.to).toMatchObject({
        name: `Destino aprobado ${run} (por confirmar)`,
        provisional: true,
      });

      // The lists passengers pick from say it is pending; the staff catalog keeps the real name.
      const publicList = (
        await http()
          .get('/api/v1/stops')
          .query({ q: `Destino aprobado ${run}` })
          .expect(200)
      ).body as Stop[];
      expect(publicList.map((x) => x.name)).toContain(`Destino aprobado ${run} (por confirmar)`);
      const staffList = (
        await http()
          .get('/api/v1/admin/stops')
          .query({ q: `Destino aprobado ${run}` })
          .set('Authorization', admin.auth)
          .expect(200)
      ).body as Stop[];
      expect(staffList.map((x) => x.name)).toContain(`Destino aprobado ${run}`);

      // Passengers find it by the new stop, marked as pending confirmation.
      const found = (
        await http()
          .get('/api/v1/search/departures')
          .query({ from: origin.id, to: trip.to.id, date: today })
          .expect(200)
      ).body as Departure[];
      expect(found).toHaveLength(1);
      expect(found[0]!.to.provisional).toBe(true);

      // Approved: the same stop becomes the real one (same id, no longer provisional).
      const approved = (
        await http()
          .post(`/api/v1/admin/stop-proposals/${first.id}/approve`)
          .set('Authorization', admin.auth)
          .send({ name: `Destino final ${run}`, zoneId: null })
          .expect(201)
      ).body as StopProposal;
      expect(approved.stop?.id).toBe(trip.to.id);
      const after = (
        await http()
          .get('/api/v1/search/departures')
          .query({ from: origin.id, to: trip.to.id, date: today })
          .expect(200)
      ).body as Departure[];
      expect(after[0]!.to).toMatchObject({ name: `Destino final ${run}` });
      expect(after[0]!.to.provisional).toBeUndefined();

      // Rejected: no more sales there and the departure is cancelled.
      const second = await propose('Destino rechazado');
      const trip2 = (await publish(second.id).expect(201)).body as DriverTrip;
      await http()
        .post(`/api/v1/admin/stop-proposals/${second.id}/reject`)
        .set('Authorization', admin.auth)
        .send({ reason: 'No hay servicio' })
        .expect(201);
      const status = await app
        .get(DatabaseService)
        .db.execute(sql`select status from trips where id = ${trip2.id}`);
      expect((status.rows[0] as { status: string }).status).toBe('cancelled');
      // And a decided proposal cannot get new departures.
      await publish(second.id).expect(409);
    },
  );
});
