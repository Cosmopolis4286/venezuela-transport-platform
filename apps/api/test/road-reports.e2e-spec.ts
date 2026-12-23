import { randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import {
  ROAD_REPORT_DAILY_LIMIT,
  type AdminRoadReport,
  type AuthResponse,
  type PlatformRole,
  type RoadReport,
} from '@vtp/shared-types';
import { eq } from 'drizzle-orm';
import request from 'supertest';
import { DatabaseService } from '../src/database/database.service.js';
import { users } from '../src/modules/identity/identity.schema.js';
import { roadReports } from '../src/modules/road-reports/road-reports.schema.js';

const expectDatabase = process.env.E2E_EXPECT_DATABASE === 'true';

/** Road reports (ADR-128): report, confirm, moderate, expire. Nothing here suspends a route. */
describe.runIf(expectDatabase)('Road reports (e2e)', () => {
  let app: NestExpressApplication;
  const http = () => request(app.getHttpServer());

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
          email: `roads-${randomUUID()}@example.com`,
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
  const reason = (res: request.Response) =>
    (res.body as { error: { reason?: string } }).error.reason;

  it('reports, confirms, verifies, resolves and expires', { timeout: 30_000 }, async () => {
    const [reporter, neighbour, moderator, reviewer] = [
      await person('finance'),
      await person('finance'),
      await person('support'),
      await person('reviewer'),
    ];
    const place = `Puente sobre el río ${randomUUID().slice(0, 6)}`;

    // Signing in is required to report; reading is public.
    await http().post('/api/v1/me/road-reports').send({}).expect(401);
    const created = (
      await http()
        .post('/api/v1/me/road-reports')
        .set('Authorization', reporter.auth)
        .send({ category: 'bridge_damaged', place, note: 'Un carril cerrado' })
        .expect(201)
    ).body as RoadReport;
    expect(created).toMatchObject({ status: 'pending', stillThere: 1, cleared: 0, mine: true });

    // Anyone reads it, marked as unverified, and a bad category is refused.
    const publicList = (await http().get('/api/v1/road-reports').expect(200)).body as RoadReport[];
    expect(publicList.find((r) => r.id === created.id)).toMatchObject({
      status: 'pending',
      mine: false,
      myConfirmation: null,
    });
    await http()
      .post('/api/v1/me/road-reports')
      .set('Authorization', reporter.auth)
      .send({ category: 'ufo', place })
      .expect(400);

    // A passenger without a recent confirmed booking can neither report nor confirm (ADR-190).
    const passenger = await person();
    const ineligible = await http()
      .post('/api/v1/me/road-reports')
      .set('Authorization', passenger.auth)
      .send({ category: 'delay', place: 'Peaje de prueba' })
      .expect(409);
    expect((ineligible.body as { error: { reason?: string } }).error.reason).toBe(
      'ROAD_REPORT_NOT_ELIGIBLE',
    );
    expect(
      reason(
        await http()
          .post('/api/v1/me/road-reports/' + created.id + '/confirm')
          .set('Authorization', passenger.auth)
          .send({ kind: 'still_there' })
          .expect(409),
      ),
    ).toBe('ROAD_REPORT_CONFIRM_NOT_ELIGIBLE');

    // A neighbour confirms; changing the mind replaces the vote instead of adding another.
    const confirmed = (
      await http()
        .post(`/api/v1/me/road-reports/${created.id}/confirm`)
        .set('Authorization', neighbour.auth)
        .send({ kind: 'still_there' })
        .expect(200)
    ).body as RoadReport;
    expect(confirmed).toMatchObject({ stillThere: 2, myConfirmation: 'still_there' });
    const changed = (
      await http()
        .post(`/api/v1/me/road-reports/${created.id}/confirm`)
        .set('Authorization', neighbour.auth)
        .send({ kind: 'cleared' })
        .expect(200)
    ).body as RoadReport;
    expect(changed).toMatchObject({ stillThere: 1, cleared: 1, myConfirmation: 'cleared' });

    // Moderation needs the permission; an ordinary account cannot open the queue.
    await http().get('/api/v1/admin/road-reports').set('Authorization', neighbour.auth).expect(403);
    const queue = (
      await http()
        .get('/api/v1/admin/road-reports')
        .set('Authorization', moderator.auth)
        .expect(200)
    ).body as AdminRoadReport[];
    expect(queue.find((r) => r.id === created.id)).toMatchObject({
      reporterName: 'Persona Prueba',
      flaggedCleared: false,
    });

    await http()
      .post(`/api/v1/admin/road-reports/${created.id}/verify`)
      .set('Authorization', moderator.auth)
      .send({ note: 'Lo confirmó el despachador' })
      .expect(204);
    const verified = (await http().get('/api/v1/road-reports').expect(200)).body as RoadReport[];
    expect(verified.find((r) => r.id === created.id)?.status).toBe('verified');
    // Verifying twice is refused: it is no longer pending.
    expect(
      reason(
        await http()
          .post(`/api/v1/admin/road-reports/${created.id}/verify`)
          .set('Authorization', moderator.auth)
          .send({})
          .expect(409),
      ),
    ).toBe('ROAD_REPORT_CLOSED');

    // Rejecting needs a reason; resolving closes it and it leaves the public list.
    await http()
      .post(`/api/v1/admin/road-reports/${created.id}/reject`)
      .set('Authorization', moderator.auth)
      .send({})
      .expect(400);
    await http()
      .post(`/api/v1/admin/road-reports/${created.id}/resolve`)
      .set('Authorization', reviewer.auth)
      .send({})
      .expect(204);
    const after = (await http().get('/api/v1/road-reports').expect(200)).body as RoadReport[];
    expect(after.some((r) => r.id === created.id)).toBe(false);
    expect(
      reason(
        await http()
          .post(`/api/v1/me/road-reports/${created.id}/confirm`)
          .set('Authorization', neighbour.auth)
          .send({ kind: 'still_there' })
          .expect(409),
      ),
    ).toBe('ROAD_REPORT_CLOSED');

    // Sensitive allegations remain private until a moderator verifies them.
    const sensitive = (
      await http()
        .post('/api/v1/me/road-reports')
        .set('Authorization', reporter.auth)
        .send({ category: 'irregular_fare', place: 'Terminal de prueba' })
        .expect(201)
    ).body as RoadReport;
    const publicBefore = (await http().get('/api/v1/road-reports').expect(200))
      .body as RoadReport[];
    expect(publicBefore.some((r) => r.id === sensitive.id)).toBe(false);
    const own = (
      await http().get('/api/v1/me/road-reports').set('Authorization', reporter.auth).expect(200)
    ).body as RoadReport[];
    expect(own.some((r) => r.id === sensitive.id)).toBe(true);
    await http()
      .post('/api/v1/admin/road-reports/' + sensitive.id + '/verify')
      .set('Authorization', moderator.auth)
      .send({})
      .expect(204);
    const publicAfter = (await http().get('/api/v1/road-reports').expect(200)).body as RoadReport[];
    expect(publicAfter.some((r) => r.id === sensitive.id)).toBe(true);

    // A report that nobody verified expires on its own and disappears.
    const old = (
      await http()
        .post('/api/v1/me/road-reports')
        .set('Authorization', neighbour.auth)
        .send({ category: 'no_fuel', place: `Estación ${randomUUID().slice(0, 6)}` })
        .expect(201)
    ).body as RoadReport;
    await app
      .get(DatabaseService)
      .db.update(roadReports)
      .set({ expiresAt: new Date(Date.now() - 1000) })
      .where(eq(roadReports.id, old.id));
    const live = (await http().get('/api/v1/road-reports').expect(200)).body as RoadReport[];
    expect(live.some((r) => r.id === old.id)).toBe(false);
  });

  it('limits how many reports one person sends per day', { timeout: 30_000 }, async () => {
    const spammer = await person('finance');
    for (let i = 0; i < ROAD_REPORT_DAILY_LIMIT; i += 1) {
      await http()
        .post('/api/v1/me/road-reports')
        .set('Authorization', spammer.auth)
        .send({ category: 'delay', place: `Peaje número ${i}` })
        .expect(201);
    }
    expect(
      reason(
        await http()
          .post('/api/v1/me/road-reports')
          .set('Authorization', spammer.auth)
          .send({ category: 'delay', place: 'Peaje de más' })
          .expect(409),
      ),
    ).toBe('ROAD_REPORT_DAILY_LIMIT');
  });

  it(
    'keeps the photo private until a moderator verifies the report',
    { timeout: 30_000 },
    async () => {
      const [reporter, neighbour, moderator] = [
        await person('finance'),
        await person(),
        await person('reviewer'),
      ];
      const png = Buffer.concat([
        Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
        Buffer.alloc(64),
      ]);
      const created = (
        await http()
          .post('/api/v1/me/road-reports')
          .set('Authorization', reporter.auth)
          .send({ category: 'bad_road', place: `Hueco ${randomUUID().slice(0, 6)}` })
          .expect(201)
      ).body as { id: string; hasEvidence: boolean };
      expect(created.hasEvidence).toBe(false);
      // River categories are accepted like any other (ADR-203).
      const river = (
        await http()
          .post('/api/v1/me/road-reports')
          .set('Authorization', reporter.auth)
          .send({ category: 'water_low', place: `Caño ${randomUUID().slice(0, 6)}` })
          .expect(201)
      ).body as { category: string };
      expect(river.category).toBe('water_low');
      const evidence = `/api/v1/me/road-reports/${created.id}/evidence`;

      // By content: a text file named .png is refused; only the reporter can attach.
      await http()
        .put(evidence)
        .set('Authorization', reporter.auth)
        .attach('file', Buffer.from('no es una imagen'), 'foto.png')
        .expect(400);
      await http()
        .put(evidence)
        .set('Authorization', neighbour.auth)
        .attach('file', png, 'foto.png')
        .expect(404);
      const attached = await http()
        .put(evidence)
        .set('Authorization', reporter.auth)
        .attach('file', png, 'foto.png')
        .expect(200);
      expect((attached.body as { hasEvidence: boolean }).hasEvidence).toBe(true);

      // Private while unverified: the reporter and moderators see it, others do not.
      await http().get(evidence).set('Authorization', reporter.auth).expect(200);
      await http().get(evidence).set('Authorization', neighbour.auth).expect(404);
      await http()
        .get(`/api/v1/admin/road-reports/${created.id}/evidence`)
        .set('Authorization', moderator.auth)
        .expect(200);

      await http()
        .post(`/api/v1/admin/road-reports/${created.id}/verify`)
        .set('Authorization', moderator.auth)
        .send({})
        .expect(204);
      await http().get(evidence).set('Authorization', neighbour.auth).expect(200);

      // A rejected report keeps no photo.
      await http()
        .post(`/api/v1/admin/road-reports/${created.id}/reject`)
        .set('Authorization', moderator.auth)
        .send({ note: 'No corresponde' })
        .expect(204);
      await http().get(evidence).set('Authorization', reporter.auth).expect(404);
    },
  );

  it(
    'lets the reporter remove their photo, and resolving a report drops it',
    { timeout: 30_000 },
    async () => {
      const [reporter, neighbour, moderator] = [
        await person('finance'),
        await person(),
        await person('reviewer'),
      ];
      const png = Buffer.concat([
        Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
        Buffer.alloc(64),
      ]);
      const make = async () => {
        const created = (
          await http()
            .post('/api/v1/me/road-reports')
            .set('Authorization', reporter.auth)
            .send({ category: 'bad_road', place: `Hueco ${randomUUID().slice(0, 6)}` })
            .expect(201)
        ).body as { id: string };
        const url = `/api/v1/me/road-reports/${created.id}/evidence`;
        await http()
          .put(url)
          .set('Authorization', reporter.auth)
          .attach('file', png, 'f.png')
          .expect(200);
        return { id: created.id, url };
      };

      const first = await make();
      const headers = (await http().get(first.url).set('Authorization', reporter.auth).expect(200))
        .headers;
      expect(headers['x-content-type-options']).toBe('nosniff');
      await http().delete(first.url).set('Authorization', neighbour.auth).expect(404);
      const removed = await http()
        .delete(first.url)
        .set('Authorization', reporter.auth)
        .expect(200);
      expect((removed.body as { hasEvidence: boolean }).hasEvidence).toBe(false);
      await http().get(first.url).set('Authorization', reporter.auth).expect(404);

      const second = await make();
      await http()
        .post(`/api/v1/admin/road-reports/${second.id}/resolve`)
        .set('Authorization', moderator.auth)
        .send({})
        .expect(204);
      await http().get(second.url).set('Authorization', reporter.auth).expect(404);
    },
  );
});
