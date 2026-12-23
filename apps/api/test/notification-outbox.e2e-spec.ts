import { randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { NOTIFICATION_KINDS } from '@vtp/shared-types';
import { eq } from 'drizzle-orm';
import { setErrorSink } from '../src/common/alerts/error-alerts.js';
import { DatabaseService } from '../src/database/database.service.js';
import { users } from '../src/modules/identity/identity.schema.js';
import {
  notificationOutbox,
  notifications,
  pushDevices,
} from '../src/modules/notifications/notifications.schema.js';
import { NotificationsService } from '../src/modules/notifications/notifications.service.js';

const expectDatabase = process.env.E2E_EXPECT_DATABASE === 'true';

class FlakyPush {
  readonly enabled = true;
  down = true;
  readonly sent: { to: string; title: string; body: string }[] = [];
  async send(messages: FlakyPush['sent']) {
    if (this.down) throw new Error('Expo is down');
    this.sent.push(...messages);
    return { invalidTokens: [] };
  }
}

class FlakyMailer {
  readonly enabled = true;
  down = true;
  readonly sent: { to: string; subject: string; text: string }[] = [];
  async send(message: FlakyMailer['sent'][number]) {
    if (this.down) throw new Error('SMTP is down');
    this.sent.push(message);
  }
}

/** A notice that could not be delivered is kept and retried later (ADR-155). */
describe.runIf(expectDatabase)('Notification outbox (e2e)', () => {
  let app: NestExpressApplication;
  const push = new FlakyPush();
  const mail = new FlakyMailer();

  beforeAll(async () => {
    const { AppModule } = await import('../src/app.module.js');
    const { PUSH_SENDER } = await import('../src/modules/notifications/push-sender.js');
    const { MAILER } = await import('../src/mail/mailer.js');
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PUSH_SENDER)
      .useValue(push)
      .overrideProvider(MAILER)
      .useValue(mail)
      .compile();
    app = moduleRef.createNestApplication<NestExpressApplication>();
    await app.init();
  });

  afterAll(async () => {
    await app?.close();
  });

  it('keeps a failed notice, retries it later and drops it once delivered', async () => {
    const db = app.get(DatabaseService).db;
    const service = app.get(NotificationsService);
    const email = `outbox-${randomUUID()}@example.com`;
    const [user] = await db.insert(users).values({ email, firstName: 'Ana' }).returning();
    const token = `ExponentPushToken[${randomUUID()}]`;
    await db.insert(pushDevices).values({
      userId: user!.id,
      token,
      app: 'passenger',
      platform: 'android',
      locale: 'en',
    });
    const ofUser = async () =>
      (await db.select().from(notificationOutbox)).filter((r) =>
        (r.payload as { userIds: string[] }).userIds.includes(user!.id),
      );

    service.send({
      kind: NOTIFICATION_KINDS[0]!,
      userIds: [user!.id],
      app: 'passenger',
      email: true,
      text: (_m, locale) => ({ title: `Hola ${locale}`, body: `Cuerpo ${locale}` }),
    });
    await service.settled();

    // Both providers were down: the notice stays, with what is left to do.
    const [kept] = await ofUser();
    expect(kept).toMatchObject({ status: 'pending', attempts: 1 });
    expect(kept?.todo).toMatchObject({ push: true, email: [user!.id] });

    // Not due yet: the sweep leaves it. (Sweeps here touch only our notice: a later `now` would
    // otherwise re-deliver other test files' notices that are in flight in the shared database.)
    const ours = [kept!.id];
    await service.sweep(new Date(), ours);
    expect((await ofUser())[0]?.attempts).toBe(1);

    // Push comes back first: only push is retried, the e-mail stays pending.
    push.down = false;
    await service.sweep(new Date(Date.now() + 2 * 60_000), ours);
    const pushed = () => push.sent.filter((m) => m.to === token);
    expect(pushed()).toHaveLength(1);
    expect(pushed()[0]?.title).toBe('Hola en');
    const [partial] = await ofUser();
    expect(partial).toMatchObject({ attempts: 2 });
    expect(partial?.todo).toMatchObject({ push: false, email: [user!.id] });

    // Then the mail server: delivered, the row is gone, nothing is repeated.
    mail.down = false;
    await service.sweep(new Date(Date.now() + 10 * 60_000), ours);
    expect(mail.sent.filter((m) => m.to === email)).toHaveLength(1);
    expect(await ofUser()).toHaveLength(0);
    await service.sweep(new Date(Date.now() + 3_600_000), ours);
    expect(pushed()).toHaveLength(1);
    const log = await db.select().from(notifications).where(eq(notifications.userId, user!.id));
    expect(
      log
        .filter((l) => l.status === 'sent')
        .map((l) => l.channel)
        .sort(),
    ).toEqual(['email', 'push']);
  });

  it('gives up after the last retry and keeps the notice for support', async () => {
    const db = app.get(DatabaseService).db;
    const service = app.get(NotificationsService);
    push.down = true;
    mail.down = true;
    const email = `outbox-dead-${randomUUID()}@example.com`;
    const [user] = await db.insert(users).values({ email, firstName: 'Luis' }).returning();
    await db.insert(pushDevices).values({
      userId: user!.id,
      token: `ExponentPushToken[${randomUUID()}]`,
      app: 'passenger',
      platform: 'ios',
      locale: 'es',
    });
    service.send({
      kind: NOTIFICATION_KINDS[0]!,
      userIds: [user!.id],
      app: 'passenger',
      text: () => ({ title: 'T', body: 'B' }),
    });
    await service.settled();
    // The operator hears of it, once, when it gives up (not on every failed retry).
    const alerts: string[] = [];
    setErrorSink((e, request) => alerts.push(`${request.path}: ${(e as Error).message}`));
    const [mine] = (await db.select().from(notificationOutbox)).filter((r) =>
      (r.payload as { userIds: string[] }).userIds.includes(user!.id),
    );
    let at = Date.now();
    for (let i = 0; i < 6; i += 1) {
      at += 4 * 3_600_000;
      await service.sweep(new Date(at), [mine!.id]);
    }
    setErrorSink(undefined);
    const ours = alerts.filter((a) => a.startsWith('notifications-dead'));
    expect(ours).toHaveLength(1);
    expect(ours[0]).toMatch(/A payment_confirmed notice gave up after 5 attempts/);
    expect(ours.join()).not.toContain(email);
    const rows = (await db.select().from(notificationOutbox)).filter((r) =>
      (r.payload as { userIds: string[] }).userIds.includes(user!.id),
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ status: 'dead', attempts: 5 });
    push.down = false;
    mail.down = false;
  });

  it('respects the groups a person turned off, except notices that must arrive', async () => {
    const db = app.get(DatabaseService).db;
    const service = app.get(NotificationsService);
    push.down = false;
    mail.down = false;
    const email = `outbox-prefs-${randomUUID()}@example.com`;
    const [user] = await db.insert(users).values({ email, firstName: 'Eva' }).returning();
    await db.insert(pushDevices).values({
      userId: user!.id,
      token: `ExponentPushToken[${randomUUID()}]`,
      app: 'passenger',
      platform: 'android',
      locale: 'es',
    });
    const notice = (kind: (typeof NOTIFICATION_KINDS)[number]) => ({
      kind,
      userIds: [user!.id],
      app: 'passenger' as const,
      email: true,
      text: () => ({ title: kind, body: 'B' }),
    });
    const sentFor = (kind: string) => ({
      push: push.sent.filter((m) => m.title === kind).length,
      email: mail.sent.filter((m) => m.to === email && m.subject === kind).length,
    });

    // Everything on by default.
    expect(await service.preferences(user!.id, 'passenger')).toEqual(
      expect.arrayContaining([{ category: 'bookings', push: true, email: true }]),
    );
    expect((await service.preferences(user!.id, 'transport')).map((p) => p.category)).toContain(
      'work',
    );

    // Push off for the bookings group: only the e-mail arrives.
    await service.setPreference(user!.id, {
      category: 'bookings',
      channel: 'push',
      enabled: false,
    });
    service.send(notice('booking_cancelled'));
    await service.settled();
    expect(sentFor('booking_cancelled')).toEqual({ push: 0, email: 1 });
    expect((await service.preferences(user!.id, 'passenger'))[0]).toMatchObject({
      category: 'bookings',
      push: false,
      email: true,
    });

    // Another group is not affected, and a notice that cannot be turned off always arrives.
    service.send(notice('trip_reminder'));
    service.send(notice('safety_alert'));
    await service.settled();
    expect(sentFor('trip_reminder')).toEqual({ push: 1, email: 1 });
    await service.setPreference(user!.id, {
      category: 'bookings',
      channel: 'email',
      enabled: false,
    });
    for (const category of ['reminders', 'taxi'] as const) {
      for (const channel of ['push', 'email'] as const) {
        await service.setPreference(user!.id, { category, channel, enabled: false });
      }
    }
    service.send(notice('safety_alert'));
    service.send(notice('taxi_accepted'));
    await service.settled();
    expect(sentFor('taxi_accepted')).toEqual({ push: 0, email: 0 });
    expect(sentFor('safety_alert')).toEqual({ push: 2, email: 2 });

    // Turning it back on works.
    await service.setPreference(user!.id, { category: 'taxi', channel: 'push', enabled: true });
    service.send(notice('taxi_accepted'));
    await service.settled();
    expect(sentFor('taxi_accepted').push).toBe(1);
  });
});
