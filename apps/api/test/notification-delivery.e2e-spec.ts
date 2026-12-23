import { randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import type { AuthResponse, DeliveryOverview, PlatformRole } from '@vtp/shared-types';
import { eq } from 'drizzle-orm';
import request from 'supertest';
import { DatabaseService } from '../src/database/database.service.js';
import { users } from '../src/modules/identity/identity.schema.js';
import {
  notificationOutbox,
  notifications,
} from '../src/modules/notifications/notifications.schema.js';

const expectDatabase = process.env.E2E_EXPECT_DATABASE === 'true';
const PASSWORD = 'una frase larga de prueba';

/** Support sees the delivery log and the retry queue of the notices (ADR-215). */
describe.runIf(expectDatabase)('Notification delivery status (e2e)', () => {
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

  const person = async (label: string, platformRole?: PlatformRole) => {
    const res = (
      await http()
        .post('/api/v1/auth/register')
        .send({
          email: `delivery-${label}-${run}@example.com`,
          password: PASSWORD,
          firstName: 'Persona',
          lastName: label,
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

  it('lists deliveries and the queue for support, and retries a notice that gave up', async () => {
    const db = app.get(DatabaseService).db;
    const support = await person('support', 'support');
    const nobody = await person('nobody');
    const reviewer = await person('reviewer', 'reviewer');
    const get = (query: string, auth: string) =>
      http().get(`/api/v1/admin/notification-delivery${query}`).set('Authorization', auth);

    // Staff with accounts access only.
    await get('', nobody.auth).expect(403);
    await get('', reviewer.auth).expect(403);

    await db.insert(notifications).values([
      { userId: nobody.user.id, kind: 'trip_reminder', channel: 'push', status: 'sent' },
      {
        userId: nobody.user.id,
        kind: 'trip_reminder',
        channel: 'email',
        status: 'failed',
        error: 'SMTP down',
        reference: 'b1',
      },
    ]);
    const [dead] = await db
      .insert(notificationOutbox)
      .values({
        payload: { kind: 'trip_reminder', userIds: [nobody.user.id, support.user.id] },
        todo: {},
        status: 'dead',
        attempts: 5,
        nextAttemptAt: new Date(Date.now() + 3_600_000),
        lastError: 'Expo down',
      })
      .returning();

    const all = (await get('', support.auth).expect(200)).body as DeliveryOverview;
    expect(all.last24h.failed).toBeGreaterThanOrEqual(1);
    expect(all.last24h.sent).toBeGreaterThanOrEqual(1);
    expect(all.dead).toBeGreaterThanOrEqual(1);
    expect(all.queue[0]).toMatchObject({ status: 'dead' });
    expect(all.queue.find((q) => q.id === dead!.id)).toMatchObject({
      kind: 'trip_reminder',
      recipients: 2,
      attempts: 5,
      lastError: 'Expo down',
    });

    // Filter by person and status; the e-mail of the person comes along.
    const failed = (await get(`?userId=${nobody.user.id}&status=failed`, support.auth).expect(200))
      .body as DeliveryOverview;
    expect(failed.records).toHaveLength(1);
    expect(failed.records[0]).toMatchObject({
      channel: 'email',
      error: 'SMTP down',
      reference: 'b1',
      email: `delivery-nobody-${run}@example.com`,
    });
    // An unknown filter is ignored, not an error.
    expect((await get('?status=bogus&userId=nope', support.auth).expect(200)).body).toBeTruthy();

    // Retry: only a notice that gave up; it goes back to pending now.
    await http()
      .post(`/api/v1/admin/notification-delivery/${dead!.id}/retry`)
      .set('Authorization', nobody.auth)
      .expect(403);
    await http()
      .post(`/api/v1/admin/notification-delivery/${dead!.id}/retry`)
      .set('Authorization', support.auth)
      .expect(204);
    const [again] = await db
      .select()
      .from(notificationOutbox)
      .where(eq(notificationOutbox.id, dead!.id));
    expect(again).toMatchObject({ status: 'pending', attempts: 0 });
    await http()
      .post(`/api/v1/admin/notification-delivery/${dead!.id}/retry`)
      .set('Authorization', support.auth)
      .expect(404);
    await db.delete(notificationOutbox).where(eq(notificationOutbox.id, dead!.id));
  });
});
