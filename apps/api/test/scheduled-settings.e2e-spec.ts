import { randomInt, randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import type {
  AdminSettlementSummary,
  AuthResponse,
  PlatformRole,
  ScheduledSetting,
  SettingChange,
  SettlementPolicy,
} from '@vtp/shared-types';
import request from 'supertest';
import { and, eq, sql } from 'drizzle-orm';
import { DatabaseService } from '../src/database/database.service.js';
import { notifications } from '../src/modules/notifications/notifications.schema.js';
import { NotificationsService } from '../src/modules/notifications/notifications.service.js';
import { ScheduledSettingsService } from '../src/modules/settlements/scheduled-settings.service.js';
import { users } from '../src/modules/identity/identity.schema.js';

const expectDatabase = process.env.E2E_EXPECT_DATABASE === 'true';

/** Commission and refund changes set to start later (ADR-067). */
describe.runIf(expectDatabase)('Scheduled settings (e2e)', () => {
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
          email: `scheduled-${randomUUID()}@example.com`,
          password: 'una frase larga de prueba',
          firstName: 'Persona',
          lastName: 'Prueba',
          client: 'transport',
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

  it('applies a change on its date, and can be cancelled before', async () => {
    const admin = await person('admin');
    const owner = await person();
    const {
      body: { organization },
    } = await http()
      .post('/api/v1/organizations')
      .set('Authorization', owner.auth)
      .send({
        type: 'bus_company',
        legalName: `Programado ${randomUUID().slice(0, 8)}`,
        rif: `J-${randomInt(10_000_000, 99_999_999)}-${randomInt(0, 9)}`,
      })
      .expect(201)
      .then((r) => r as { body: { organization: { id: string } } });
    await http()
      .post(`/api/v1/admin/organizations/${organization.id}/review`)
      .set('Authorization', admin.auth)
      .send({ decision: 'approve' })
      .expect(200);
    const db = app.get(DatabaseService).db;
    const inMinutes = (m: number) => new Date(Date.now() + m * 60_000).toISOString();
    const schedule = (body: object, auth = admin.auth) =>
      http().post('/api/v1/admin/scheduled-settings').set('Authorization', auth).send(body);
    const pending = async () =>
      (
        await http()
          .get('/api/v1/admin/scheduled-settings')
          .set('Authorization', admin.auth)
          .expect(200)
      ).body as ScheduledSetting[];
    const mine = async () =>
      (await pending()).filter((s) => s.organization?.id === organization.id);
    const summary = async () =>
      (
        await http()
          .get(`/api/v1/admin/organizations/${organization.id}/settlement`)
          .set('Authorization', admin.auth)
          .expect(200)
      ).body as AdminSettlementSummary & { commissionOverride: string | null };
    const dueNow = (id: string) =>
      db.execute(
        sql`update scheduled_settings set effective_from = now() - interval '1 minute' where id = ${id}`,
      );
    const base = { organizationId: organization.id, key: 'commission_rate' };
    // E-mails the owner got about scheduled changes (ADR-068).
    const heard = async () => {
      await app.get(NotificationsService).settled();
      return (
        await db
          .select({ id: notifications.id })
          .from(notifications)
          .where(
            and(
              eq(notifications.userId, owner.user.id),
              eq(notifications.kind, 'setting_scheduled'),
              eq(notifications.channel, 'email'),
            ),
          )
      ).length;
    };

    // What is refused.
    await schedule({ ...base, value: '6.00', effectiveFrom: inMinutes(1) }).expect(400);
    await schedule({ ...base, value: '6.00', effectiveFrom: inMinutes(400 * 24 * 60) }).expect(400);
    await schedule({ ...base, value: '6.00', effectiveFrom: 'mañana' }).expect(400);
    await schedule({ ...base, value: '150', effectiveFrom: inMinutes(10) }).expect(400);
    await schedule({ ...base, value: [], effectiveFrom: inMinutes(10) }).expect(400);
    await schedule({
      ...base,
      key: 'refund_tiers',
      value: [],
      effectiveFrom: inMinutes(10),
    }).expect(400);
    await schedule({
      ...base,
      key: 'suburban_refund_tiers',
      value: [{ hoursBefore: 2, percent: 50 }],
      effectiveFrom: inMinutes(10),
    }).expect(400);
    await schedule({ key: 'commission_rate', value: null, effectiveFrom: inMinutes(10) }).expect(
      400,
    );
    await schedule({ key: 'ride_cancellation', value: '5', effectiveFrom: inMinutes(10) }).expect(
      400,
    );
    await schedule({
      ...base,
      organizationId: randomUUID(),
      value: '6.00',
      effectiveFrom: inMinutes(10),
    }).expect(404);
    await schedule({ ...base, value: '6.00', effectiveFrom: inMinutes(10) }, owner.auth).expect(
      403,
    );
    expect(await mine()).toEqual([]);

    // Scheduled: nothing changes yet, and it shows what applies now next to what will.
    const before = await summary();
    expect(before.commissionOverride).toBeNull();
    const created = (
      await schedule({
        ...base,
        value: '6',
        effectiveFrom: inMinutes(10),
        reason: 'Acuerdo de enero',
      }).expect(201)
    ).body as ScheduledSetting;
    expect(created).toMatchObject({
      key: 'commission_rate',
      value: '6.00',
      current: null,
      reason: 'Acuerdo de enero',
    });
    expect((await summary()).commissionRate).toBe(before.commissionRate);
    expect(await mine()).toHaveLength(1);
    // The operator's owner is told as soon as it is scheduled.
    expect(await heard()).toBe(1);

    // Its date comes: the first reader applies it, with a history line dated at the schedule.
    await dueNow(created.id);
    const after = await summary();
    expect(after.commissionRate).toBe('6.00');
    expect(after.commissionOverride).toBe('6.00');
    expect(await mine()).toEqual([]);
    const lines = (
      await http()
        .get(`/api/v1/admin/settings-history?organizationId=${organization.id}&key=commission_rate`)
        .set('Authorization', admin.auth)
        .expect(200)
    ).body as SettingChange[];
    expect(lines[0]).toMatchObject({ from: null, to: '6.00', reason: 'Acuerdo de enero' });
    expect(new Date(lines[0]!.effectiveFrom).getTime()).toBeLessThan(Date.now());

    // Cancelled before its date: it never applies, and cancelling twice is a 409.
    const tiers = [{ hoursBefore: 24, percent: 80 }];
    const second = (
      await schedule({
        ...base,
        key: 'refund_tiers',
        value: tiers,
        effectiveFrom: inMinutes(30),
      }).expect(201)
    ).body as ScheduledSetting;
    await http()
      .delete(`/api/v1/admin/scheduled-settings/${second.id}`)
      .set('Authorization', owner.auth)
      .expect(403);
    expect(await heard()).toBe(2);
    await http()
      .delete(`/api/v1/admin/scheduled-settings/${second.id}`)
      .set('Authorization', admin.auth)
      .expect(204);
    // ...and when it is cancelled.
    expect(await heard()).toBe(3);
    const again = await http()
      .delete(`/api/v1/admin/scheduled-settings/${second.id}`)
      .set('Authorization', admin.auth)
      .expect(409);
    expect(again.body.error).toMatchObject({ reason: 'SCHEDULED_SETTING_CLOSED' });
    await dueNow(second.id);
    expect(await app.get(ScheduledSettingsService).sweep()).toBe(0);
    expect((await summary()).refundTiersOverride ?? null).toBeNull();

    // Back to the platform's value, scheduled.
    const revert = (
      await schedule({ ...base, value: null, effectiveFrom: inMinutes(10) }).expect(201)
    ).body as ScheduledSetting;
    expect(revert).toMatchObject({ value: null, current: '6.00' });
    await dueNow(revert.id);
    await app.get(ScheduledSettingsService).sweep();
    const reverted = await summary();
    expect(reverted.commissionOverride).toBeNull();
    expect(reverted.commissionRate).toBe(before.commissionRate);

    // The platform defaults, applied by the sweep (what the periodic job runs), then restored.
    const current = (
      await http()
        .get('/api/v1/admin/settlement-policy')
        .set('Authorization', admin.auth)
        .expect(200)
    ).body as SettlementPolicy;
    try {
      const platform = (
        await schedule({
          key: 'commission_rate',
          value: '12.00',
          effectiveFrom: inMinutes(10),
        }).expect(201)
      ).body as ScheduledSetting;
      expect(platform).toMatchObject({ organization: null, current: current.commissionRate });
      // A platform change reaches the operators without a value of their own for it: this one has none now.
      expect(await heard()).toBe(5);
      await dueNow(platform.id);
      expect(await app.get(ScheduledSettingsService).sweep()).toBe(1);
      const applied = (
        await http()
          .get('/api/v1/admin/settlement-policy')
          .set('Authorization', admin.auth)
          .expect(200)
      ).body as SettlementPolicy;
      expect(applied.commissionRate).toBe('12.00');
    } finally {
      await http()
        .put('/api/v1/admin/settlement-policy')
        .set('Authorization', admin.auth)
        .send(current);
    }
  });
});
