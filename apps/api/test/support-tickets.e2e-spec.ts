import { randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import type {
  AdminSupportCounts,
  AdminSupportMetrics,
  AdminSupportTicketDetail,
  AdminSupportTicketSummary,
  AuthResponse,
  InboxResponse,
  SupportTicketDetail,
  SupportTicketSummary,
} from '@vtp/shared-types';
import { eq, inArray, sql } from 'drizzle-orm';
import request from 'supertest';
import { DatabaseService } from '../src/database/database.service.js';
import { users } from '../src/modules/identity/identity.schema.js';
import { notifications } from '../src/modules/notifications/notifications.schema.js';
import { RetentionService } from '../src/modules/retention/retention.service.js';
import { supportTickets } from '../src/modules/support/support-tickets.schema.js';
import { NotificationsService } from '../src/modules/notifications/notifications.service.js';

const expectDatabase = process.env.E2E_EXPECT_DATABASE === 'true';

/** Support requests (ADR-237): the person writes, support answers, the person is told. */
describe.runIf(expectDatabase)('Support tickets (e2e)', () => {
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

  const person = async (platformRole?: 'support' | 'reviewer') => {
    const res = (
      await http()
        .post('/api/v1/auth/register')
        .send({
          email: `sop-${randomUUID()}@example.com`,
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
    return { id: res.user.id, auth: `Bearer ${res.tokens.accessToken}` };
  };

  const open = async (auth: string, body: Record<string, unknown> = {}) =>
    (
      await http()
        .post('/api/v1/me/support/tickets')
        .set('Authorization', auth)
        .send({
          category: 'payment',
          subject: 'No me llegó el reembolso',
          body: 'Cancelé hace tres días y no veo el dinero.',
          ...body,
        })
        .expect(201)
    ).body as SupportTicketDetail;

  it('opens a request, shows it only to its owner and tells the person when support answers', async () => {
    const me = await person();
    const other = await person();
    const staff = await person('support');

    const ticket = await open(me.auth);
    expect(ticket.code).toMatch(/^SOP-[A-Z0-9]{6}$/);
    expect(ticket.status).toBe('open');
    expect(ticket.messages).toHaveLength(1);
    expect(ticket.messages[0]!.fromStaff).toBe(false);

    // Private: another person gets a 404, and so does a non-existent id.
    await http()
      .get(`/api/v1/me/support/tickets/${ticket.id}`)
      .set('Authorization', other.auth)
      .expect(404);
    expect(
      (
        (
          await http()
            .get('/api/v1/me/support/tickets')
            .set('Authorization', other.auth)
            .expect(200)
        ).body as SupportTicketSummary[]
      ).length,
    ).toBe(0);

    // Staff only: a person without the platform permission cannot read the inbox.
    await http().get('/api/v1/admin/support/tickets').set('Authorization', me.auth).expect(403);
    const inbox = (
      await http()
        .get('/api/v1/admin/support/tickets?status=open')
        .set('Authorization', staff.auth)
        .expect(200)
    ).body as AdminSupportTicketSummary[];
    expect(inbox.find((t) => t.id === ticket.id)?.requester.name).toBe('Persona Prueba');
    // The tabs of the inbox: counts per state, for staff only.
    await http()
      .get('/api/v1/admin/support/tickets/counts')
      .set('Authorization', me.auth)
      .expect(403);
    const before = (
      await http()
        .get('/api/v1/admin/support/tickets/counts')
        .set('Authorization', staff.auth)
        .expect(200)
    ).body as AdminSupportCounts;
    expect(before.open).toBeGreaterThanOrEqual(1);
    expect(before.open).toBe(inbox.length);

    const thread = (
      await http()
        .get(`/api/v1/admin/support/tickets/${ticket.id}`)
        .set('Authorization', staff.auth)
        .expect(200)
    ).body as AdminSupportTicketDetail;
    expect(thread.requester.email).toContain('@example.com');

    const answered = (
      await http()
        .post(`/api/v1/admin/support/tickets/${ticket.id}/messages`)
        .set('Authorization', staff.auth)
        .send({ body: 'Ya lo revisamos: el reembolso sale mañana.' })
        .expect(201)
    ).body as AdminSupportTicketDetail;
    expect(answered.status).toBe('answered');
    await app.get(NotificationsService).settled();

    // The person sees it as unread, the notice leads to the request, and reading clears it.
    const list = (
      await http().get('/api/v1/me/support/tickets').set('Authorization', me.auth).expect(200)
    ).body as SupportTicketSummary[];
    expect(list[0]).toMatchObject({ id: ticket.id, status: 'answered', unread: true });
    const inbox2 = (
      await http().get('/api/v1/me/notices').set('Authorization', me.auth).expect(200)
    ).body as InboxResponse;
    const notice = inbox2.items.find((n) => n.kind === 'support_replied');
    expect(notice?.reference).toEqual({ key: 'supportTicketId', id: ticket.id });

    const read = (
      await http()
        .get(`/api/v1/me/support/tickets/${ticket.id}`)
        .set('Authorization', me.auth)
        .expect(200)
    ).body as SupportTicketDetail;
    expect(read.messages.map((m) => m.fromStaff)).toEqual([false, true]);
    // The thread never says which staff member wrote.
    expect(JSON.stringify(read)).not.toContain(staff.id);
    const after = (
      await http().get('/api/v1/me/support/tickets').set('Authorization', me.auth).expect(200)
    ).body as SupportTicketSummary[];
    expect(after[0]!.unread).toBe(false);

    // The person answers: it is waiting for support again. Closing and rating follow.
    const again = (
      await http()
        .post(`/api/v1/me/support/tickets/${ticket.id}/messages`)
        .set('Authorization', me.auth)
        .send({ body: 'Gracias, espero el reembolso.' })
        .expect(201)
    ).body as SupportTicketDetail;
    expect(again.status).toBe('open');
    await http()
      .post(`/api/v1/me/support/tickets/${ticket.id}/rating`)
      .set('Authorization', me.auth)
      .send({ stars: 5 })
      .expect(409);
    const closed = (
      await http()
        .post(`/api/v1/me/support/tickets/${ticket.id}/close`)
        .set('Authorization', me.auth)
        .expect(201)
    ).body as SupportTicketDetail;
    expect(closed.status).toBe('closed');
    const rated = (
      await http()
        .post(`/api/v1/me/support/tickets/${ticket.id}/rating`)
        .set('Authorization', me.auth)
        .send({ stars: 4, comment: 'Rápido' })
        .expect(201)
    ).body as SupportTicketDetail;
    expect(rated.rating).toEqual({ stars: 4, comment: 'Rápido' });
    await http()
      .post(`/api/v1/me/support/tickets/${ticket.id}/rating`)
      .set('Authorization', me.auth)
      .send({ stars: 9 })
      .expect(400);
  });

  it('limits floods: open requests, and messages while support has not answered', async () => {
    const me = await person();
    const first = await open(me.auth);
    // Three messages in a row without an answer is the limit.
    for (const text of ['Sigo esperando', 'Hola?']) {
      await http()
        .post(`/api/v1/me/support/tickets/${first.id}/messages`)
        .set('Authorization', me.auth)
        .send({ body: text })
        .expect(201);
    }
    const blocked = await http()
      .post(`/api/v1/me/support/tickets/${first.id}/messages`)
      .set('Authorization', me.auth)
      .send({ body: 'Otra vez' })
      .expect(429);
    expect(blocked.body.error.reason).toBe('SUPPORT_AWAITING_REPLY');

    for (let i = 0; i < 4; i += 1) await open(me.auth);
    const tooMany = await http()
      .post('/api/v1/me/support/tickets')
      .set('Authorization', me.auth)
      .send({ category: 'other', subject: 'Una más', body: 'Texto de prueba' })
      .expect(429);
    expect(tooMany.body.error.reason).toBe('SUPPORT_TOO_MANY_OPEN');

    // Reopening counts like opening: close one, open another, and the closed one stays closed.
    await http()
      .post(`/api/v1/me/support/tickets/${first.id}/close`)
      .set('Authorization', me.auth)
      .expect(201);
    await open(me.auth);
    const reopen = await http()
      .post(`/api/v1/me/support/tickets/${first.id}/messages`)
      .set('Authorization', me.auth)
      .send({ body: 'Quiero reabrirla' })
      .expect(429);
    expect(reopen.body.error.reason).toBe('SUPPORT_TOO_MANY_OPEN');

    // A booking code that is not the person's own is refused.
    const fresh = await person();
    const refused = await http()
      .post('/api/v1/me/support/tickets')
      .set('Authorization', fresh.auth)
      .send({
        category: 'booking',
        subject: 'Mi reserva',
        body: 'Texto de prueba',
        bookingCode: 'VTP-AAAAAA',
      })
      .expect(409);
    expect(refused.body.error.reason).toBe('SUPPORT_NOT_YOUR_BOOKING');
  });

  it('names the company a request is about, and erases old closed requests', async () => {
    const staff = await person('support');
    const company = async (auth: string) =>
      (
        await http()
          .post('/api/v1/organizations')
          .set('Authorization', auth)
          .send({
            type: 'tourism_operator',
            legalName: `Empresa Soporte ${randomUUID().slice(0, 6)}`,
            rif: `J-${Math.floor(10_000_000 + Math.random() * 80_000_000)}-3`,
          })
          .expect(201)
      ).body.organization as { id: string; legalName: string };

    // The only company of the person is taken without asking.
    const owner = await person();
    const mine = await company(owner.auth);
    const about = await open(owner.auth, { category: 'organization' });
    const detail = (
      await http()
        .get(`/api/v1/admin/support/tickets/${about.id}`)
        .set('Authorization', staff.auth)
        .expect(200)
    ).body as AdminSupportTicketDetail;
    expect(detail.organization).toEqual({ id: mine.id, name: mine.legalName });
    const inbox = (
      await http().get('/api/v1/admin/support/tickets').set('Authorization', staff.auth).expect(200)
    ).body as AdminSupportTicketSummary[];
    expect(inbox.find((row) => row.id === about.id)?.organization?.name).toBe(mine.legalName);

    // Someone else's company is refused; another topic never carries one.
    const stranger = await company((await person()).auth);
    const refused = await http()
      .post('/api/v1/me/support/tickets')
      .set('Authorization', owner.auth)
      .send({
        category: 'organization',
        subject: 'Otra empresa',
        body: 'Texto de prueba',
        organizationId: stranger.id,
      })
      .expect(409);
    expect(refused.body.error.reason).toBe('SUPPORT_NOT_YOUR_ORGANIZATION');
    const payment = await open(owner.auth, { organizationId: mine.id });
    const paymentDetail = (
      await http()
        .get(`/api/v1/admin/support/tickets/${payment.id}`)
        .set('Authorization', staff.auth)
        .expect(200)
    ).body as AdminSupportTicketDetail;
    expect(paymentDetail.organization).toBeNull();

    // Closed for over two years: erased with its messages. Closed recently: kept.
    for (const ticket of [about, payment]) {
      await http()
        .post(`/api/v1/me/support/tickets/${ticket.id}/close`)
        .set('Authorization', owner.auth)
        .expect(201);
    }
    const { db } = app.get(DatabaseService);
    await db
      .update(supportTickets)
      .set({ closedAt: sql`now() - interval '3 years'` })
      .where(eq(supportTickets.id, about.id));
    await app.get(RetentionService).sweep();
    const left = await db
      .select({ id: supportTickets.id })
      .from(supportTickets)
      .where(inArray(supportTickets.id, [about.id, payment.id]));
    expect(left).toEqual([{ id: payment.id }]);
  });

  it('measures how fast and how well support answers (ADR-347)', async () => {
    const staff = await person('support');
    const me = await person();
    const metrics = async () =>
      (
        await http()
          .get('/api/v1/admin/support/tickets/metrics')
          .set('Authorization', staff.auth)
          .expect(200)
      ).body as AdminSupportMetrics;
    await http()
      .get('/api/v1/admin/support/tickets/metrics')
      .set('Authorization', me.auth)
      .expect(403);

    const before = await metrics();
    expect(before.days).toBe(30);
    const ticket = await open(me.auth, { category: 'app' });
    const waiting = await metrics();
    expect(waiting.opened).toBe(before.opened + 1);
    expect(waiting.answered).toBe(before.answered);
    expect(waiting.waiting.total).toBe(before.waiting.total + 1);
    expect(waiting.byCategory.find((row) => row.category === 'app')?.opened).toBe(
      (before.byCategory.find((row) => row.category === 'app')?.opened ?? 0) + 1,
    );

    // Support answers 90 minutes after it was opened: it counts as answered, within a day.
    await app
      .get(DatabaseService)
      .db.update(supportTickets)
      .set({ createdAt: sql`now() - interval '90 minutes'` })
      .where(eq(supportTickets.id, ticket.id));
    await http()
      .post(`/api/v1/admin/support/tickets/${ticket.id}/messages`)
      .set('Authorization', staff.auth)
      .send({ body: 'Ya lo revisamos' })
      .expect(201);
    const answered = await metrics();
    expect(answered.answered).toBe(before.answered + 1);
    expect(answered.waiting.total).toBe(before.waiting.total);
    expect(answered.firstResponse).not.toBeNull();
    expect(answered.firstResponse!.within24hPercent).toBeGreaterThan(0);

    // A rating on a closed request enters the average.
    await http()
      .post(`/api/v1/me/support/tickets/${ticket.id}/close`)
      .set('Authorization', me.auth)
      .expect(201);
    await http()
      .post(`/api/v1/me/support/tickets/${ticket.id}/rating`)
      .set('Authorization', me.auth)
      .send({ stars: 5 })
      .expect(201);
    const rated = await metrics();
    expect(rated.rating!.count).toBe((before.rating?.count ?? 0) + 1);
    expect(rated.rating!.average).toBeGreaterThanOrEqual(1);
    expect(rated.rating!.average).toBeLessThanOrEqual(5);
  });

  it('tells the support team when a person writes and nobody is on it (ADR-348)', async () => {
    const staff = await person('support');
    const reviewer = await person('reviewer');
    const me = await person();
    const { db } = app.get(DatabaseService);
    const notifier = app.get(NotificationsService);
    const told = async (userId: string) =>
      (await db.select().from(notifications).where(eq(notifications.userId, userId))).filter(
        (row) => row.kind === 'support_request_received',
      ).length;

    const ticket = await open(me.auth);
    await notifier.settled();
    expect(await told(staff.id)).toBe(1);
    // It is in the bell of the web panels, pointing to the support inbox.
    const bell = (
      await http().get('/api/v1/me/notices').set('Authorization', staff.auth).expect(200)
    ).body as InboxResponse;
    expect(bell.items.find((item) => item.kind === 'support_request_received')).toMatchObject({
      reference: { key: 'screen', id: 'admin-support' },
    });
    // A role that does not attend support is not told; neither is the person themselves.
    expect(await told(reviewer.id)).toBe(0);
    expect(await told(me.id)).toBe(0);

    // More messages while it waits add no noise.
    await http()
      .post(`/api/v1/me/support/tickets/${ticket.id}/messages`)
      .set('Authorization', me.auth)
      .send({ body: 'Sigo esperando' })
      .expect(201);
    await notifier.settled();
    expect(await told(staff.id)).toBe(1);

    // Once support answered, the person writing again puts it back on support's table.
    await http()
      .post(`/api/v1/admin/support/tickets/${ticket.id}/messages`)
      .set('Authorization', staff.auth)
      .send({ body: 'Ya lo vemos' })
      .expect(201);
    await http()
      .post(`/api/v1/me/support/tickets/${ticket.id}/messages`)
      .set('Authorization', me.auth)
      .send({ body: 'Gracias, una pregunta más' })
      .expect(201);
    await notifier.settled();
    expect(await told(staff.id)).toBe(2);
  });
});
