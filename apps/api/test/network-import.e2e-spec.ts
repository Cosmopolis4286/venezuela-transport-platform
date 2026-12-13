import { randomInt, randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import type { AuthResponse, NetworkImportResult, Route, RouteSummary } from '@vtp/shared-types';
import { eq } from 'drizzle-orm';
import request from 'supertest';
import { DatabaseService } from '../src/database/database.service.js';
import { users } from '../src/modules/identity/identity.schema.js';

const expectDatabase = process.env.E2E_EXPECT_DATABASE === 'true';

/** Bulk load of the network by platform staff (ADR-093). */
describe.runIf(expectDatabase)('Network import (e2e)', () => {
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
          email: `imp-${name}-${run}@example.test`,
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

  it('checks first, writes only a clean file, and leaves existing things alone', async () => {
    const db = app.get(DatabaseService).db;
    const admin = await register('admin');
    const owner = await register('dueno');
    await db.update(users).set({ platformRole: 'admin' }).where(eq(users.id, admin.user.id));
    const rif = `J-${randomInt(10_000_000, 99_999_999)}-3`;
    const { organization } = (
      await http()
        .post('/api/v1/organizations')
        .set('Authorization', owner.auth)
        .send({ type: 'bus_company', legalName: `Línea Delta ${run}`, rif })
        .expect(201)
    ).body as { organization: { id: string } };

    const triunfo = `El Triunfo ${run}`;
    const tucupita = `Terminal Tucupita ${run}`;
    const line = `Triunfo – Tucupita ${run}`;
    const file = (extra = '') =>
      [
        'tipo;a;b;c;d;e;f;g',
        '# paradas',
        `parada;parada;${triunfo};El Triunfo;Bolívar;8.30;-62.50`,
        `parada;terminal;${tucupita};Tucupita;Delta Amacuro;9.06;-62.05`,
        `ruta;${rif};${line};bus`,
        `tramo;${line};${triunfo};0`,
        `tramo;${line};${tucupita};150`,
        `tarifa;${line};${triunfo};${tucupita};6,50;USD`,
        `horario;${line};06:30;mar+jue;2026-12-01;40;estándar`,
        extra,
      ].join('\n');
    const importer = (csv: string, apply: boolean, who = admin) =>
      http()
        .post('/api/v1/admin/network/import')
        .set('Authorization', who.auth)
        .send({ csv, apply });

    // Not for operators; a bad file reports its lines and writes nothing.
    await importer(file(), false, owner).expect(403);
    const bad = (
      await importer(
        file(
          `tarifa;${line};${tucupita};${triunfo};5;USD\nhorario;${line};25:00;lun;2026-12-01;40`,
        ),
        true,
      ).expect(200)
    ).body as NetworkImportResult;
    expect(bad.applied).toBe(false);
    expect(bad.rows.filter((r) => r.status === 'error').map((r) => r.line)).toEqual([5, 10, 11]);
    expect(
      (await db.query.stops.findFirst({ where: (s, { eq: same }) => same(s.name, triunfo) })) ??
        null,
    ).toBeNull();

    // A check run writes nothing either.
    const dry = (await importer(file(), false).expect(200)).body as NetworkImportResult;
    expect(dry).toMatchObject({ applied: false, counts: { error: 0 } });
    expect(dry.counts.ok).toBe(7);

    // Writing creates the stops and a draft route with its stops, fare and schedule.
    const done = (await importer(file(), true).expect(200)).body as NetworkImportResult;
    expect(done).toMatchObject({ applied: true, counts: { error: 0, ok: 7 } });
    const org = `/api/v1/organizations/${organization.id}`;
    const listed = (await http().get(`${org}/routes`).set('Authorization', owner.auth).expect(200))
      .body as RouteSummary[];
    const summary = listed.find((r) => r.name === line)!;
    expect(summary.status).toBe('draft');
    const route = (
      await http().get(`${org}/routes/${summary.id}`).set('Authorization', owner.auth).expect(200)
    ).body as Route;
    expect(route.stops.map((s) => s.minutesFromOrigin)).toEqual([0, 150]);
    expect(route.fares[0]).toMatchObject({ amount: '6.50', currency: 'USD' });
    expect(route.schedules[0]).toMatchObject({
      departureTime: '06:30',
      daysOfWeek: [2, 4],
      seats: 40,
    });

    // Sending the same file again changes nothing.
    const again = (await importer(file(), true).expect(200)).body as NetworkImportResult;
    expect(again).toMatchObject({
      applied: true,
      counts: { error: 0, ok: 0, exists: 3, skipped: 4 },
    });
  });
});
