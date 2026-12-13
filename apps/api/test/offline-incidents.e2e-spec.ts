import { randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import type { AuthResponse, OfflineBoardingIncident } from '@vtp/shared-types';
import { and, eq } from 'drizzle-orm';
import request from 'supertest';
import { DatabaseService } from '../src/database/database.service.js';
import { auditEvents } from '../src/modules/audit/audit.schema.js';
import { offlineIncidentReviews } from '../src/modules/bookings/offline-incidents.schema.js';
import { users } from '../src/modules/identity/identity.schema.js';

const expectDatabase = process.env.E2E_EXPECT_DATABASE === 'true';

/** Staff review of offline boardings rejected after a reassignment: audit-only, first decision final. */
describe.runIf(expectDatabase)('Offline boarding incidents (e2e)', () => {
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
          email: `inc-${name}-${run}@example.test`,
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

  it('lists pending first, records one final decision and keeps the original event', async () => {
    const db = app.get(DatabaseService).db;
    const admin = await register('admin');
    const finance = await register('finanzas');
    const nobody = await register('nadie');
    await db.update(users).set({ platformRole: 'admin' }).where(eq(users.id, admin.user.id));
    await db.update(users).set({ platformRole: 'finance' }).where(eq(users.id, finance.user.id));

    const report = async (when: Date) => {
      const [event] = await db
        .insert(auditEvents)
        .values({
          action: 'ticket.offline_rejected_reassigned',
          actorUserId: nobody.user.id,
          targetType: 'booking',
          targetId: randomUUID(),
          metadata: {
            organizationId: randomUUID(),
            tripId: randomUUID(),
            passengerId: randomUUID(),
            assignedDriverUserId: admin.user.id,
            attemptedBoardedAt: when.toISOString(),
          },
        })
        .returning();
      return event!;
    };
    const older = await report(new Date(Date.now() - 3600_000));
    const newer = await report(new Date());

    // --- Only platform staff with the permission see or decide.
    await http()
      .get('/api/v1/admin/offline-boarding-incidents')
      .set('Authorization', nobody.auth)
      .expect(403);
    await http()
      .get('/api/v1/admin/offline-boarding-incidents')
      .set('Authorization', finance.auth)
      .expect(403);

    const list = async () =>
      (
        await http()
          .get('/api/v1/admin/offline-boarding-incidents')
          .set('Authorization', admin.auth)
          .expect(200)
      ).body as OfflineBoardingIncident[];
    const mine = (all: OfflineBoardingIncident[]) =>
      all.filter((i) => [older.id, newer.id].includes(i.id));
    expect(mine(await list()).map((i) => i.id)).toEqual([newer.id, older.id]);
    expect(mine(await list())[0]).toMatchObject({
      formerDriverName: 'nadie Prueba',
      assignedDriverName: 'admin Prueba',
      decision: null,
    });

    // --- A decision needs a note, an existing incident and a valid choice.
    const review = (id: string, body: object) =>
      http()
        .post(`/api/v1/admin/offline-boarding-incidents/${id}/review`)
        .set('Authorization', admin.auth)
        .send(body);
    await review(newer.id, { decision: 'accepted_as_reported' }).expect(400);
    await review(newer.id, { decision: 'maybe', notes: 'no sé' }).expect(400);
    await review(randomUUID(), { decision: 'not_accepted', notes: 'no existe' }).expect(404);
    await review(newer.id, { decision: 'not_accepted', notes: ' Sin evidencia ' }).expect(200);

    // --- The first decision stands; the original event is untouched; reviewed ones go last.
    const second = await review(newer.id, {
      decision: 'accepted_as_reported',
      notes: 'cambio',
    }).expect(409);
    expect(second.body.error.reason).toBe('INCIDENT_ALREADY_REVIEWED');
    const after = mine(await list());
    expect(after.map((i) => i.id)).toEqual([older.id, newer.id]);
    expect(after[1]).toMatchObject({
      decision: 'not_accepted',
      notes: 'Sin evidencia',
      reviewerName: 'admin Prueba',
    });
    const [original] = await db.select().from(auditEvents).where(eq(auditEvents.id, newer.id));
    expect(original?.metadata).toEqual(newer.metadata);

    // Concurrent administrative requests must yield exactly one accepted decision.
    const concurrentIncident = await report(new Date(Date.now() + 1000));
    const concurrentResults = await Promise.all([
      review(concurrentIncident.id, {
        decision: 'accepted_as_reported',
        notes: 'Evidencia confirmada',
      }).then((response) => response.status),
      review(concurrentIncident.id, {
        decision: 'not_accepted',
        notes: 'Evidencia insuficiente',
      }).then((response) => response.status),
    ]);
    expect(concurrentResults.sort((a, b) => a - b)).toEqual([200, 409]);
    const claims = await db
      .select()
      .from(offlineIncidentReviews)
      .where(eq(offlineIncidentReviews.incidentId, concurrentIncident.id));
    const concurrentDecisions = await db
      .select()
      .from(auditEvents)
      .where(
        and(
          eq(auditEvents.action, 'ticket.offline_reassignment_reviewed'),
          eq(auditEvents.targetId, concurrentIncident.id),
        ),
      );
    expect(claims).toHaveLength(1);
    expect(concurrentDecisions).toHaveLength(1);
  });
});
