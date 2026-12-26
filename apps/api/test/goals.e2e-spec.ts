import { randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import type { AuthResponse, Goal, PlatformRole } from '@vtp/shared-types';
import { and, eq } from 'drizzle-orm';
import request from 'supertest';
import { DatabaseService } from '../src/database/database.service.js';
import { GoalsDigestService } from '../src/modules/goals/goals-digest.service.js';
import { goalDigests } from '../src/modules/goals/goals.schema.js';
import { users } from '../src/modules/identity/identity.schema.js';
import { inboxNotices } from '../src/modules/notifications/notifications.schema.js';
import { NotificationsService } from '../src/modules/notifications/notifications.service.js';

const expectDatabase = process.env.E2E_EXPECT_DATABASE === 'true';

/** Platform goals (ADR-303): admins write, finance reads, the Monday note tells what is late. */
describe.runIf(expectDatabase)('Platform goals (e2e)', () => {
  let app: NestExpressApplication;
  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    process.env.AUTH_RATE_LIMIT_MAX = '1000';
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

  const staff = async (role: PlatformRole | null) => {
    const res = (
      await http()
        .post('/api/v1/auth/register')
        .send({
          email: `goals-${role ?? 'none'}-${randomUUID()}@example.com`,
          password: 'una frase larga de prueba',
          firstName: 'Equipo',
          lastName: 'Metas',
          client: 'web',
          acceptTerms: true,
        })
        .expect(201)
    ).body as AuthResponse;
    await app
      .get(DatabaseService)
      .db.update(users)
      .set({ platformRole: role })
      .where(eq(users.id, res.user.id));
    return { id: res.user.id, auth: `Bearer ${res.tokens.accessToken}` };
  };

  it('keeps figure goals and milestones, measures the figures and tells what is late', async () => {
    const admin = await staff('admin');
    const finance = await staff('finance');
    const support = await staff('support');
    const db = app.get(DatabaseService).db;
    const goals = '/api/v1/admin/goals';
    const write = (who: { auth: string }, body: object) =>
      http().post(goals).set('Authorization', who.auth).send(body);
    const list = async (who = admin) =>
      (await http().get(goals).set('Authorization', who.auth).expect(200)).body as Goal[];

    // Who may read and who may write.
    await http().get(goals).set('Authorization', support.auth).expect(403);
    await write(finance, { kind: 'milestone', title: 'Piloto en Casacoima' }).expect(403);

    // A figure goal needs its figure, period and target, and a currency only when it is money.
    const figure = {
      kind: 'metric',
      title: 'Comisión del mes',
      metric: 'commission',
      period: 'month',
      target: '100.00',
    };
    await write(admin, figure).expect(400);
    await write(admin, { ...figure, currency: 'USD', target: '0' }).expect(400);
    await write(admin, { ...figure, metric: 'new_users', currency: 'USD' }).expect(400);
    await write(admin, { ...figure, currency: 'USD', dueOn: '2027-01-01' }).expect(400);
    await write(admin, { kind: 'metric', title: 'Sin cifra' }).expect(400);
    await write(admin, { kind: 'milestone', title: 'Con cifra', target: '5.00' }).expect(400);
    const money = (await write(admin, { ...figure, currency: 'USD' }).expect(201)).body as Goal;
    expect(money).toMatchObject({
      kind: 'metric',
      metric: 'commission',
      currency: 'USD',
      target: '100.00',
    });
    expect(money.progress).toMatchObject({
      state: expect.stringMatching(/reached|on_track|behind/),
    });
    const count = (
      await write(admin, {
        kind: 'metric',
        title: 'Usuarios nuevos del trimestre',
        metric: 'new_users',
        period: 'quarter',
        target: '1000',
      }).expect(201)
    ).body as Goal;
    expect(count.currency).toBeNull();

    // A milestone past its date shows as overdue until it is done.
    const milestone = (
      await write(admin, {
        kind: 'milestone',
        title: 'Piloto en Casacoima',
        dueOn: '2020-01-31',
      }).expect(201)
    ).body as Goal;
    expect(milestone).toMatchObject({ status: 'pending', overdue: true, progress: null });
    expect((await list(finance)).map((g) => g.id)).toContain(milestone.id);

    // Editing: finance cannot; a milestone has no target, a figure has no status.
    const patch = (who: { auth: string }, id: string, body: object) =>
      http().patch(`${goals}/${id}`).set('Authorization', who.auth).send(body);
    await patch(finance, milestone.id, { status: 'done' }).expect(403);
    await patch(admin, milestone.id, { target: '5.00' }).expect(400);
    await patch(admin, money.id, { status: 'done' }).expect(400);
    await patch(admin, randomUUID(), { title: 'No existe' }).expect(404);
    expect(
      ((await patch(admin, money.id, { target: '250' }).expect(200)).body as Goal).target,
    ).toBe('250.00');

    // The Monday note goes once to who can see the goals, because the milestone is late.
    const digest = app.get(GoalsDigestService);
    const now = new Date();
    expect(await digest.run(now)).toBeGreaterThanOrEqual(2);
    expect(await digest.run(now)).toBe(0);
    await app.get(NotificationsService).settled();
    const notices = await db
      .select({ userId: inboxNotices.userId })
      .from(inboxNotices)
      .where(and(eq(inboxNotices.kind, 'goals_weekly')));
    expect(notices.map((n) => n.userId)).toEqual(expect.arrayContaining([admin.id, finance.id]));
    expect(notices.map((n) => n.userId)).not.toContain(support.id);

    // Once it is done nothing is late any more; deleting is for admins only.
    expect(
      ((await patch(admin, milestone.id, { status: 'done' }).expect(200)).body as Goal).overdue,
    ).toBe(false);
    await http().delete(`${goals}/${milestone.id}`).set('Authorization', finance.auth).expect(403);
    for (const id of [milestone.id, money.id, count.id]) {
      await http().delete(`${goals}/${id}`).set('Authorization', admin.auth).expect(204);
    }
    await http().delete(`${goals}/${milestone.id}`).set('Authorization', admin.auth).expect(404);
    expect(await list()).toEqual([]);
    // Next week with nothing late there is no note (and the week row is only taken when needed).
    expect(await digest.run(new Date(now.getTime() + 8 * 24 * 3_600_000))).toBe(0);
    expect(await db.select().from(goalDigests)).toHaveLength(1);
  });
});
