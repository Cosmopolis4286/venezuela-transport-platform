import { randomInt, randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import type { AdminAccount, AuthResponse, PlatformRole } from '@vtp/shared-types';
import { and, eq } from 'drizzle-orm';
import request from 'supertest';
import { DatabaseService } from '../src/database/database.service.js';
import { auditEvents } from '../src/modules/audit/audit.schema.js';
import { users } from '../src/modules/identity/identity.schema.js';
import { TaxiService } from '../src/modules/taxi/taxi.service.js';

const expectDatabase = process.env.E2E_EXPECT_DATABASE === 'true';
const PASSWORD = 'una frase larga de prueba';

/** Staff block and unblock accounts that abuse the service (ADR-078). */
describe.runIf(expectDatabase)('Blocked accounts (e2e)', () => {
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
    const email = `blocked-${label}-${run}@example.com`;
    const res = (
      await http()
        .post('/api/v1/auth/register')
        .send({
          email,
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
    return { email, auth: `Bearer ${res.tokens.accessToken}`, user: res.user };
  };
  const reasonOf = (res: { body: { error?: { reason?: string } } }) => res.body.error?.reason;

  it('finds an account, blocks it and unblocks it, leaving a trail', async () => {
    const admin = await person('admin', 'admin');
    const support = await person('support', 'support');
    const reviewer = await person('reviewer', 'reviewer');
    const abuser = await person('abuser');
    const search = (q: string, auth = support.auth) =>
      http().get('/api/v1/admin/accounts').query({ q }).set('Authorization', auth);

    // --- Only the roles with the permission; short searches find nothing.
    await search(abuser.email, reviewer.auth).expect(403);
    await search(abuser.email, abuser.auth).expect(403);
    expect((await search('ab').expect(200)).body).toEqual([]);
    const found = (await search(abuser.email).expect(200)).body as AdminAccount[];
    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject({
      userId: abuser.user.id,
      email: abuser.email,
      guest: false,
      staff: false,
      status: 'active',
      blockedAt: null,
      rides: { total: 0, unanswered: 0 },
    });
    // By part of the name too.
    const byName = (await search(`Persona abuser`).expect(200)).body as AdminAccount[];
    expect(byName.map((a) => a.userId)).toContain(abuser.user.id);

    // --- Cannot block staff, oneself or a made-up account; a reason is required.
    const block = (userId: string, body: object, auth = support.auth) =>
      http().post(`/api/v1/admin/accounts/${userId}/block`).set('Authorization', auth).send(body);
    expect(reasonOf(await block(admin.user.id, { reason: 'Pedidos falsos' }).expect(409))).toBe(
      'ACCOUNT_NOT_BLOCKABLE',
    );
    expect(reasonOf(await block(support.user.id, { reason: 'Pedidos falsos' }).expect(409))).toBe(
      'ACCOUNT_NOT_BLOCKABLE',
    );
    await block(randomUUID(), { reason: 'Pedidos falsos' }).expect(404);
    await block(abuser.user.id, { reason: 'no' }).expect(400);
    await block(abuser.user.id, {}).expect(400);
    await block(abuser.user.id, { reason: 'Pedidos falsos' }, reviewer.auth).expect(403);

    // --- Blocking closes the sessions and refuses the sign-in with its own reason.
    await http().get('/api/v1/me').set('Authorization', abuser.auth).expect(200);
    const blocked = (
      await block(abuser.user.id, { reason: '  Pide viajes falsos a los conductores  ' }).expect(
        200,
      )
    ).body as AdminAccount;
    expect(blocked).toMatchObject({
      status: 'suspended',
      blockedReason: 'Pide viajes falsos a los conductores',
      blockedAt: expect.any(String),
    });
    await http().get('/api/v1/me').set('Authorization', abuser.auth).expect(401);
    const login = await http()
      .post('/api/v1/auth/login')
      .send({ email: abuser.email, password: PASSWORD, client: 'web' })
      .expect(403);
    expect(reasonOf(login)).toBe('ACCOUNT_BLOCKED');
    const list = (
      await http()
        .get('/api/v1/admin/accounts/blocked')
        .set('Authorization', support.auth)
        .expect(200)
    ).body as AdminAccount[];
    expect(list.map((a) => a.userId)).toContain(abuser.user.id);

    // --- Any channel refuses a blocked passenger: WhatsApp and staff reuse the guest row.
    const [row] = await app
      .get(DatabaseService)
      .db.select()
      .from(users)
      .where(eq(users.id, abuser.user.id));
    await expect(
      app.get(TaxiService).request(
        { user: row! },
        {
          kind: 'stretch',
          fromStopId: randomUUID(),
          toStopId: randomUUID(),
          mode: 'motorcycle',
          address: 'Calle 1 con 2',
          passengers: 1,
        },
        { ip: null, userAgent: null } as never,
      ),
    ).rejects.toMatchObject({ reason: 'ACCOUNT_BLOCKED' });

    // --- Audit trail of both steps, with who and why.
    const db = app.get(DatabaseService).db;
    const [event] = await db
      .select()
      .from(auditEvents)
      .where(
        and(eq(auditEvents.action, 'account.blocked'), eq(auditEvents.targetId, abuser.user.id)),
      );
    expect(event).toMatchObject({
      actorUserId: support.user.id,
      metadata: { reason: 'Pide viajes falsos a los conductores', withdrawnRequests: 0 },
    });

    // --- Unblocking lets the person in again, with a new sign-in.
    const unblocked = (
      await http()
        .post(`/api/v1/admin/accounts/${abuser.user.id}/unblock`)
        .set('Authorization', support.auth)
        .expect(200)
    ).body as AdminAccount;
    expect(unblocked).toMatchObject({ status: 'active', blockedAt: null, blockedReason: null });
    await http()
      .post('/api/v1/auth/login')
      .send({ email: abuser.email, password: PASSWORD, client: 'web' })
      .expect(200);
    const [unblockEvent] = await db
      .select()
      .from(auditEvents)
      .where(
        and(eq(auditEvents.action, 'account.unblocked'), eq(auditEvents.targetId, abuser.user.id)),
      );
    expect(unblockEvent).toBeDefined();
  });

  it('lists staff and recent accounts and lets only admins change platform roles', async () => {
    const admin = await person('admin2', 'admin');
    const support = await person('support2', 'support');
    const member = await person('member2');
    const role = (auth: string, userId: string, value: string | null) =>
      http()
        .put(`/api/v1/admin/accounts/${userId}/platform-role`)
        .set('Authorization', auth)
        .send({ role: value });

    // Support can look (accounts.block) but not give roles (staff.manage, admins only).
    await role(support.auth, member.user.id, 'reviewer').expect(403);
    await http().get('/api/v1/admin/accounts/staff').set('Authorization', support.auth).expect(403);
    const recent = (
      await http()
        .get('/api/v1/admin/accounts/recent')
        .set('Authorization', support.auth)
        .expect(200)
    ).body as AdminAccount[];
    expect(recent.some((a) => a.userId === member.user.id)).toBe(true);

    // Not on yourself, not on nonsense; then a role is given, shows in staff and is audited.
    expect(reasonOf(await role(admin.auth, admin.user.id, 'support').expect(409))).toBe(
      'PLATFORM_ROLE_NOT_ASSIGNABLE',
    );
    await role(admin.auth, member.user.id, 'owner').expect(400);
    const given = (await role(admin.auth, member.user.id, 'reviewer').expect(200)).body as {
      platformRole: string;
      memberships: unknown[];
    };
    expect(given.platformRole).toBe('reviewer');
    expect(given.memberships).toEqual([]);
    const staff = (
      await http().get('/api/v1/admin/accounts/staff').set('Authorization', admin.auth).expect(200)
    ).body as AdminAccount[];
    expect(staff.find((a) => a.userId === member.user.id)?.platformRole).toBe('reviewer');
    // The new role works at once (it is read on every request).
    await http().get('/api/v1/admin/accounts/recent').set('Authorization', member.auth).expect(403);
    await role(admin.auth, member.user.id, null).expect(200);
    const detail = (
      await http()
        .get(`/api/v1/admin/accounts/${member.user.id}`)
        .set('Authorization', support.auth)
        .expect(200)
    ).body as { platformRole: string | null; bookings: number };
    expect(detail).toMatchObject({ platformRole: null, bookings: 0 });
    expect(
      await app
        .get(DatabaseService)
        .db.select({ metadata: auditEvents.metadata })
        .from(auditEvents)
        .where(
          and(
            eq(auditEvents.action, 'user.platform_role_changed'),
            eq(auditEvents.targetId, member.user.id),
          ),
        ),
    ).toHaveLength(2);
  });

  it('creates, edits, lists, closes sessions of and deletes accounts (admins only)', async () => {
    const admin = await person('admin3', 'admin');
    const support = await person('support3', 'support');
    const target = await person('target3');
    const post = (auth: string, body: object) =>
      http().post('/api/v1/admin/accounts').set('Authorization', auth).send(body);
    const email = `creada-${run}@example.com`;

    // Support can look but not write.
    await post(support.auth, { firstName: 'A', lastName: 'B', email }).expect(403);
    await http()
      .patch(`/api/v1/admin/accounts/${target.user.id}`)
      .set('Authorization', support.auth)
      .send({ firstName: 'X' })
      .expect(403);
    await http()
      .delete(`/api/v1/admin/accounts/${target.user.id}`)
      .set('Authorization', support.auth)
      .expect(403);

    // Create: needs a contact, refuses duplicates, signs in with the password given.
    expect(reasonOf(await post(admin.auth, { firstName: 'A', lastName: 'B' }).expect(409))).toBe(
      'ACCOUNT_CONTACT_REQUIRED',
    );
    expect(
      reasonOf(
        await post(admin.auth, { firstName: 'A', lastName: 'B', email: target.email }).expect(409),
      ),
    ).toBe('CONTACT_TAKEN');
    await post(admin.auth, { firstName: 'A', lastName: 'B', email: 'no-es-correo' }).expect(400);
    const created = (
      await post(admin.auth, {
        firstName: 'Ana',
        lastName: 'Creada',
        email,
        phone: '0412-5550123',
        password: PASSWORD,
      }).expect(201)
    ).body as { userId: string; email: string; phone: string };
    expect(created.email).toBe(email);
    expect(created.phone).toBe('+584125550123');
    await http()
      .post('/api/v1/auth/login')
      .send({ email, password: PASSWORD, client: 'web' })
      .expect(200);

    // Edit: names and contacts; taking a contact someone has is refused; staff and self too.
    const edit = (auth: string, id: string, body: object) =>
      http().patch(`/api/v1/admin/accounts/${id}`).set('Authorization', auth).send(body);
    const edited = (await edit(admin.auth, created.userId, { firstName: 'Ana María' }).expect(200))
      .body as { name: string };
    expect(edited.name).toBe('Ana María Creada');
    expect(
      reasonOf(await edit(admin.auth, created.userId, { email: target.email }).expect(409)),
    ).toBe('CONTACT_TAKEN');
    expect(
      reasonOf(await edit(admin.auth, created.userId, { email: null, phone: null }).expect(409)),
    ).toBe('ACCOUNT_CONTACT_REQUIRED');
    expect(reasonOf(await edit(admin.auth, admin.user.id, { firstName: 'Yo' }).expect(409))).toBe(
      'ACCOUNT_NOT_EDITABLE',
    );
    expect(reasonOf(await edit(admin.auth, support.user.id, { firstName: 'Yo' }).expect(409))).toBe(
      'ACCOUNT_NOT_EDITABLE',
    );
    const newEmail = `cambiada-${run}@example.com`;
    await edit(admin.auth, created.userId, { email: newEmail }).expect(200);
    const [row] = await app
      .get(DatabaseService)
      .db.select()
      .from(users)
      .where(eq(users.id, created.userId));
    expect(row?.email).toBe(newEmail);
    expect(row?.emailVerifiedAt).toBeNull();

    // List: filters and pages.
    const listed = (
      await http()
        .get('/api/v1/admin/accounts/list')
        .query({ q: newEmail, status: 'active', role: 'none' })
        .set('Authorization', support.auth)
        .expect(200)
    ).body as { items: AdminAccount[]; total: number; page: number };
    expect(listed.total).toBe(1);
    expect(listed.items[0]?.userId).toBe(created.userId);
    const staffOnly = (
      await http()
        .get('/api/v1/admin/accounts/list')
        .query({ role: 'any', q: `-${run}` })
        .set('Authorization', support.auth)
        .expect(200)
    ).body as { items: AdminAccount[] };
    expect(staffOnly.items.every((a) => a.staff)).toBe(true);
    const owners = (
      await http()
        .get('/api/v1/admin/accounts/list')
        .query({ orgRole: 'owner' })
        .set('Authorization', support.auth)
        .expect(200)
    ).body as { items: { memberships: { role: string }[] }[] };
    expect(owners.items.every((a) => a.memberships.some((m) => m.role === 'owner'))).toBe(true);
    await http()
      .get('/api/v1/admin/accounts/organizations')
      .set('Authorization', support.auth)
      .expect(200);

    // Close sessions: the target's token stops working.
    await http().get('/api/v1/me').set('Authorization', target.auth).expect(200);
    await http()
      .post(`/api/v1/admin/accounts/${target.user.id}/close-sessions`)
      .set('Authorization', admin.auth)
      .expect(204);
    await http().get('/api/v1/me').set('Authorization', target.auth).expect(401);

    // Delete: anonymized, gone from the default list, audited; never yourself or staff.
    await http()
      .delete(`/api/v1/admin/accounts/${admin.user.id}`)
      .set('Authorization', admin.auth)
      .expect(409);
    await http()
      .delete(`/api/v1/admin/accounts/${support.user.id}`)
      .set('Authorization', admin.auth)
      .expect(409);
    await http()
      .delete(`/api/v1/admin/accounts/${created.userId}`)
      .set('Authorization', admin.auth)
      .expect(204);
    const [gone] = await app
      .get(DatabaseService)
      .db.select()
      .from(users)
      .where(eq(users.id, created.userId));
    expect(gone).toMatchObject({ status: 'deleted', email: null });
    await http()
      .delete(`/api/v1/admin/accounts/${created.userId}`)
      .set('Authorization', admin.auth)
      .expect(409);
    const actions = (
      await app
        .get(DatabaseService)
        .db.select({ action: auditEvents.action, actor: auditEvents.actorUserId })
        .from(auditEvents)
        .where(eq(auditEvents.targetId, created.userId))
    ).map((e) => e.action);
    expect(actions).toEqual(
      expect.arrayContaining(['user.created_by_staff', 'user.updated_by_staff', 'user.deleted']),
    );
  });

  it('blocks a guest of the app, found by id', async () => {
    const support = await person('guest-support', 'support');
    const guest = (
      await http()
        .post('/api/v1/auth/guest')
        .send({ client: 'passenger', acceptTerms: true })
        .expect(201)
    ).body as AuthResponse;
    const auth = `Bearer ${guest.tokens.accessToken}`;
    const found = (
      await http()
        .get('/api/v1/admin/accounts')
        .query({ q: guest.user.id })
        .set('Authorization', support.auth)
        .expect(200)
    ).body as AdminAccount[];
    expect(found[0]).toMatchObject({ userId: guest.user.id, guest: true });
    await http()
      .post(`/api/v1/admin/accounts/${guest.user.id}/block`)
      .set('Authorization', support.auth)
      .send({ reason: `Insultos ${randomInt(100, 999)}` })
      .expect(200);
    await http().get('/api/v1/me').set('Authorization', auth).expect(401);
  });
  it('keeps the pilot reports (RCV gaps, low fares) for the roles that need them', async () => {
    const finance = await person('finance', 'finance');
    const support = await person('reports-support', 'support');
    const nobody = await person('nobody');
    const get = (path: string, auth: string) => http().get(path).set('Authorization', auth);
    const put = (path: string, auth: string) => http().put(path).set('Authorization', auth);
    await get('/api/v1/admin/vehicles/rcv-gaps', nobody.auth).expect(403);
    expect(
      Array.isArray((await get('/api/v1/admin/vehicles/rcv-gaps', support.auth).expect(200)).body),
    ).toBe(true);
    // The launch checklist is readable by the staff that sees organizations, not by anyone else.
    await get('/api/v1/admin/launch-readiness', nobody.auth).expect(403);
    const readiness = (await get('/api/v1/admin/launch-readiness', support.auth).expect(200)).body;
    expect(readiness.checks.map((c: { id: string }) => c.id)).toEqual(
      expect.arrayContaining(['mail', 'push', 'stops', 'fares', 'rcv', 'payment-accounts']),
    );
    expect(Array.isArray(readiness.stretches)).toBe(true);
    expect(JSON.stringify(readiness)).not.toMatch(/password|secret|smtp/i);
    // Fares are money: finance and admins only.
    await get('/api/v1/admin/taxi/low-fares', support.auth).expect(403);
    await get('/api/v1/admin/taxi/low-fares', nobody.auth).expect(403);
    expect((await get('/api/v1/admin/taxi/low-fares', finance.auth).expect(200)).body).toEqual(
      expect.any(Array),
    );
    // Many guests from one address are flagged to staff, not blocked.
    await get('/api/v1/admin/accounts/bursts', nobody.auth).expect(403);
    for (let i = 0; i < 30; i++) {
      await http()
        .post('/api/v1/auth/guest')
        .send({ client: 'passenger', acceptTerms: true })
        .expect(201);
    }
    const bursts = (await get('/api/v1/admin/accounts/bursts', support.auth).expect(200)).body as {
      guests: number;
      recentGuestIds: string[];
    }[];
    expect(bursts.length).toBeGreaterThan(0);
    expect(bursts[0]!.guests).toBeGreaterThanOrEqual(30);
    // Accounts that hold and abandon seats, skip cash reservations or get payments rejected (ADR-228).
    await get('/api/v1/admin/accounts/abuse', nobody.auth).expect(403);
    expect((await get('/api/v1/admin/accounts/abuse', support.auth).expect(200)).body).toEqual(
      expect.any(Array),
    );
    // Thresholds: finance edits them within limits, and the change is audited.
    const settings = { ratioPercent: 40, minRides: 8, windowDays: 14 };
    await put('/api/v1/admin/taxi/low-fares/settings', support.auth).send(settings).expect(403);
    await put('/api/v1/admin/taxi/low-fares/settings', finance.auth)
      .send({ ...settings, ratioPercent: 5 })
      .expect(400);
    await put('/api/v1/admin/taxi/low-fares/settings', finance.auth).send(settings).expect(200);
    expect(
      (await get('/api/v1/admin/taxi/low-fares/settings', finance.auth).expect(200)).body,
    ).toEqual(settings);
  });
});
