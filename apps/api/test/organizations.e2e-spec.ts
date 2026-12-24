import { randomInt, randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import type {
  AccessCode,
  AuthResponse,
  CreatedAccessCode,
  OrganizationInvitation,
  OrganizationMember,
  OrganizationMembershipSummary,
  OtpChallengeResponse,
  ReceivedInvitation,
} from '@vtp/shared-types';
import { eq } from 'drizzle-orm';
import request from 'supertest';
import { DatabaseService } from '../src/database/database.service.js';
import { users } from '../src/modules/identity/identity.schema.js';
import { accessCodes } from '../src/modules/organizations/organizations.schema.js';
import { notifications } from '../src/modules/notifications/notifications.schema.js';
import { NotificationsService } from '../src/modules/notifications/notifications.service.js';
import type { OtpMessage, OtpSender } from '../src/modules/identity/otp/otp-sender.js';

const expectDatabase = process.env.E2E_EXPECT_DATABASE === 'true';

class CapturingOtpSender implements OtpSender {
  readonly sent: OtpMessage[] = [];
  async send(message: OtpMessage): Promise<void> {
    this.sent.push(message);
  }
  codeFor(destination: string): string {
    const message = this.sent.findLast((m) => m.destination === destination);
    if (!message) throw new Error(`No code sent to ${destination}`);
    return message.code;
  }
}

class CapturingMailer {
  readonly enabled = true;
  readonly sent: { to: string; subject: string; text: string }[] = [];
  async send(message: CapturingMailer['sent'][number]) {
    this.sent.push(message);
  }
}

/** Unique, format-valid RIF for each test run. */
const uniqueRif = () => `J-${randomInt(10_000_000, 99_999_999)}-${randomInt(0, 9)}`;
const uniquePhone = () => {
  const digits = String(randomInt(1_000_000, 9_999_999));
  return { local: `0414-${digits}`, e164: `+58414${digits}` };
};

describe.runIf(expectDatabase)('Organizations (e2e)', () => {
  let app: NestExpressApplication;
  const otp = new CapturingOtpSender();
  const mailer = new CapturingMailer();
  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    process.env.AUTH_RATE_LIMIT_MAX = '1000';
    process.env.OTP_RESEND_SECONDS = '0';
    process.env.OTP_MAX_PER_HOUR = '100';
    const { AppModule } = await import('../src/app.module.js');
    const { configureApp } = await import('../src/app.setup.js');
    const { OTP_SENDER } = await import('../src/modules/identity/otp/otp-sender.js');
    const { MAILER } = await import('../src/mail/mailer.js');
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(OTP_SENDER)
      .useValue(otp)
      .overrideProvider(MAILER)
      .useValue(mailer)
      .compile();
    app = moduleRef.createNestApplication<NestExpressApplication>();
    configureApp(app);
    await app.init();
  });

  afterAll(async () => {
    await app?.close();
  });

  /** Signs in by one-time code, so the contact is verified. Returns a bearer header. */
  const signIn = async (
    channel: 'email' | 'sms',
    destination: string,
    normalized = destination,
  ) => {
    const challenge = (
      await http().post('/api/v1/auth/otp/request').send({ channel, destination }).expect(202)
    ).body as OtpChallengeResponse;
    const res = (
      await http()
        .post('/api/v1/auth/otp/verify')
        .send({ challengeId: challenge.challengeId, code: otp.codeFor(normalized), client: 'web' })
        .expect(200)
    ).body as AuthResponse;
    return { auth: `Bearer ${res.tokens.accessToken}`, user: res.user };
  };
  const newUser = () => signIn('email', `org-e2e-${randomUUID()}@example.com`);

  const createOrganization = async (auth: string, type = 'bus_company') =>
    (
      await http()
        .post('/api/v1/organizations')
        .set('Authorization', auth)
        .send({
          type,
          legalName: 'Expresos de Prueba C.A.',
          rif: uniqueRif(),
          city: 'Barquisimeto',
        })
        .expect(201)
    ).body as OrganizationMembershipSummary;

  const invite = (auth: string, organizationId: string, body: object) =>
    http()
      .post(`/api/v1/organizations/${organizationId}/invitations`)
      .set('Authorization', auth)
      .send(body);

  /** Invites by e-mail and has a fresh user accept. Returns the new member. */
  const addMember = async (ownerAuth: string, organizationId: string, role: string) => {
    const email = `member-${randomUUID()}@example.com`;
    await invite(ownerAuth, organizationId, {
      contactKind: 'email',
      destination: email,
      role,
    }).expect(201);
    const member = await signIn('email', email);
    const [received] = (
      await http().get('/api/v1/me/invitations').set('Authorization', member.auth).expect(200)
    ).body as ReceivedInvitation[];
    await http()
      .post(`/api/v1/me/invitations/${received!.id}/accept`)
      .set('Authorization', member.auth)
      .expect(204);
    return member;
  };

  const makeReviewer = async (userId: string) => {
    const database = app.get(DatabaseService);
    await database.db.update(users).set({ platformRole: 'reviewer' }).where(eq(users.id, userId));
  };

  describe('registration', () => {
    it('creates a pending organization owned by the caller, with a normalized RIF', async () => {
      const owner = await newUser();
      const res = await http()
        .post('/api/v1/organizations')
        .set('Authorization', owner.auth)
        .send({ type: 'bus_company', legalName: 'Expresos del Llano C.A.', rif: 'j123456780' })
        .expect((r) => expect([201, 409]).toContain(r.status));
      if (res.status === 201) {
        expect(res.body.organization).toMatchObject({
          rif: 'J-12345678-0',
          status: 'pending_review',
        });
        expect(res.body.role).toBe('owner');
      }

      const summary = await createOrganization(owner.auth);
      expect(summary.permissions).toEqual(
        expect.arrayContaining(['members.manage', 'trips.drive']),
      );
      const mine = (
        await http().get('/api/v1/me/organizations').set('Authorization', owner.auth).expect(200)
      ).body as OrganizationMembershipSummary[];
      expect(mine.map((m) => m.organization.id)).toContain(summary.organization.id);
    });

    it('rejects duplicate and malformed RIFs', async () => {
      const owner = await newUser();
      const rif = uniqueRif();
      const body = { type: 'taxi_line', legalName: 'Taxis Unidos', rif };
      await http()
        .post('/api/v1/organizations')
        .set('Authorization', owner.auth)
        .send(body)
        .expect(201);
      const dup = await http()
        .post('/api/v1/organizations')
        .set('Authorization', owner.auth)
        .send(body)
        .expect(409);
      expect(dup.body.error.code).toBe('CONFLICT');
      await http()
        .post('/api/v1/organizations')
        .set('Authorization', owner.auth)
        .send({ ...body, rif: 'X-1' })
        .expect(400);
    });

    it('limits how many organizations one person can have awaiting review', async () => {
      const owner = await newUser();
      for (let i = 0; i < 5; i++) await createOrganization(owner.auth);
      const res = await http()
        .post('/api/v1/organizations')
        .set('Authorization', owner.auth)
        .send({ type: 'taxi_line', legalName: 'Una más', rif: uniqueRif() })
        .expect(429);
      expect(res.body.error.code).toBe('RATE_LIMITED');
    });

    it('hides organizations from non-members', async () => {
      const owner = await newUser();
      const stranger = await newUser();
      const { organization } = await createOrganization(owner.auth);
      await http()
        .get(`/api/v1/organizations/${organization.id}`)
        .set('Authorization', stranger.auth)
        .expect(404);
      await http()
        .get('/api/v1/organizations/not-a-uuid')
        .set('Authorization', owner.auth)
        .expect(404);
    });
  });

  describe('overview (ADR-250)', () => {
    it('counts what the panel home needs, for members only', async () => {
      const owner = await newUser();
      const stranger = await newUser();
      const { organization } = await createOrganization(owner.auth);
      const overview = await http()
        .get(`/api/v1/organizations/${organization.id}/overview`)
        .set('Authorization', owner.auth)
        .expect(200);
      expect(overview.body).toMatchObject({
        routes: { total: 0, active: 0, schedules: 0 },
        vehicles: { active: 0, stopped: 0 },
        seatLayouts: 0,
        members: 1,
        drivers: 0,
        pendingInvitations: 0,
      });
      expect(overview.body.documentsMissing).toBeGreaterThanOrEqual(0);
      await http()
        .post(`/api/v1/organizations/${organization.id}/invitations`)
        .set('Authorization', owner.auth)
        .send({
          contactKind: 'email',
          destination: `x${randomInt(1e9)}@example.com`,
          role: 'driver',
        })
        .expect(201);
      const after = await http()
        .get(`/api/v1/organizations/${organization.id}/overview`)
        .set('Authorization', owner.auth)
        .expect(200);
      expect(after.body.pendingInvitations).toBe(1);
      await http()
        .get(`/api/v1/organizations/${organization.id}/overview`)
        .set('Authorization', stranger.auth)
        .expect(404);
    });
  });

  describe('invitations and roles', () => {
    it('invites a driver by phone; the driver accepts after signing in with that phone', async () => {
      const owner = await newUser();
      const { organization } = await createOrganization(owner.auth);
      const phone = uniquePhone();

      const created = (
        await invite(owner.auth, organization.id, {
          contactKind: 'phone',
          destination: phone.local,
          role: 'driver',
        }).expect(201)
      ).body as OrganizationInvitation;
      expect(created).toMatchObject({ destination: phone.e164, status: 'pending', role: 'driver' });
      await invite(owner.auth, organization.id, {
        contactKind: 'phone',
        destination: phone.e164,
        role: 'driver',
      }).expect(409);

      const driver = await signIn('sms', phone.local, phone.e164);
      const received = (
        await http().get('/api/v1/me/invitations').set('Authorization', driver.auth).expect(200)
      ).body as ReceivedInvitation[];
      expect(received).toEqual([expect.objectContaining({ id: created.id, role: 'driver' })]);
      await http()
        .post(`/api/v1/me/invitations/${created.id}/accept`)
        .set('Authorization', driver.auth)
        .expect(204);
      await http()
        .post(`/api/v1/me/invitations/${created.id}/accept`)
        .set('Authorization', driver.auth)
        .expect(404);

      const [membership] = (
        await http().get('/api/v1/me/organizations').set('Authorization', driver.auth).expect(200)
      ).body as OrganizationMembershipSummary[];
      expect(membership).toMatchObject({
        role: 'driver',
        permissions: ['trips.drive', 'tickets.validate', 'vehicles.verify', 'parcels.handle'],
      });

      // Drivers can see their organization but not manage it.
      await http()
        .get(`/api/v1/organizations/${organization.id}`)
        .set('Authorization', driver.auth)
        .expect(200);
      await http()
        .get(`/api/v1/organizations/${organization.id}/members`)
        .set('Authorization', driver.auth)
        .expect(403);
      await http()
        .patch(`/api/v1/organizations/${organization.id}`)
        .set('Authorization', driver.auth)
        .send({ city: 'Caracas' })
        .expect(403);

      const members = await http()
        .get(`/api/v1/organizations/${organization.id}/members`)
        .set('Authorization', owner.auth)
        .expect(200);
      expect(members.body.map((m: { role: string }) => m.role).sort()).toEqual(['driver', 'owner']);
    });

    it('only allows roles that exist for the organization type (taxi lines)', async () => {
      const owner = await newUser();
      const { organization } = await createOrganization(owner.auth, 'taxi_line');
      const notAllowed = await invite(owner.auth, organization.id, {
        contactKind: 'email',
        destination: `x-${randomUUID()}@example.com`,
        role: 'ticket_agent',
      }).expect(400);
      expect(notAllowed.body.error.message).toContain('taxi_line');
      const dispatcher = await addMember(owner.auth, organization.id, 'dispatcher');
      const [membership] = (
        await http()
          .get('/api/v1/me/organizations')
          .set('Authorization', dispatcher.auth)
          .expect(200)
      ).body as OrganizationMembershipSummary[];
      expect(membership).toMatchObject({ role: 'dispatcher', organization: { type: 'taxi_line' } });
    });

    it('shows invitations only for verified contacts', async () => {
      const owner = await newUser();
      const { organization } = await createOrganization(owner.auth);
      const email = `unverified-${randomUUID()}@example.com`;
      await invite(owner.auth, organization.id, {
        contactKind: 'email',
        destination: email,
        role: 'inspector',
      }).expect(201);

      // Registered with a password: the e-mail is not verified yet.
      const registered = (
        await http()
          .post('/api/v1/auth/register')
          .send({
            email,
            password: 'una-clave-larga-y-segura',
            firstName: 'Luis',
            lastName: 'Rojas',
            client: 'web',
            acceptTerms: true,
          })
          .expect(201)
      ).body as AuthResponse;
      const auth = `Bearer ${registered.tokens.accessToken}`;
      expect(
        (await http().get('/api/v1/me/invitations').set('Authorization', auth).expect(200)).body,
      ).toEqual([]);

      const challenge = (
        await http()
          .post('/api/v1/me/contact-verification/request')
          .set('Authorization', auth)
          .send({ channel: 'email', destination: email })
          .expect(202)
      ).body as OtpChallengeResponse;
      await http()
        .post('/api/v1/me/contact-verification/confirm')
        .set('Authorization', auth)
        .send({ challengeId: challenge.challengeId, code: otp.codeFor(email) })
        .expect(200);
      expect(
        (await http().get('/api/v1/me/invitations').set('Authorization', auth).expect(200)).body,
      ).toHaveLength(1);
    });

    it('lets admins revoke invitations and invitees decline them', async () => {
      const owner = await newUser();
      const { organization } = await createOrganization(owner.auth);
      const email = `revoke-${randomUUID()}@example.com`;
      const invitation = (
        await invite(owner.auth, organization.id, {
          contactKind: 'email',
          destination: email,
          role: 'ticket_agent',
        }).expect(201)
      ).body as OrganizationInvitation;
      // No account has this e-mail yet: the invitation goes to the address itself.
      await app.get(NotificationsService).settled();
      expect(mailer.sent.filter((m) => m.to === email)).toEqual([
        expect.objectContaining({ subject: expect.stringContaining('te invitó a VTP') }),
      ]);
      await http()
        .delete(`/api/v1/organizations/${organization.id}/invitations/${invitation.id}`)
        .set('Authorization', owner.auth)
        .expect(204);
      const invitee = await signIn('email', email);
      expect(
        (await http().get('/api/v1/me/invitations').set('Authorization', invitee.auth).expect(200))
          .body,
      ).toEqual([]);

      const second = (
        await invite(owner.auth, organization.id, {
          contactKind: 'email',
          destination: email,
          role: 'ticket_agent',
        }).expect(201)
      ).body as OrganizationInvitation;
      // Now it does: the notice goes to that person (and is logged).
      await app.get(NotificationsService).settled();
      expect(
        await app
          .get(DatabaseService)
          .db.select({ kind: notifications.kind, reference: notifications.reference })
          .from(notifications)
          .where(eq(notifications.userId, invitee.user.id)),
      ).toEqual([{ kind: 'invitation_received', reference: second.id }]);
      await http()
        .post(`/api/v1/me/invitations/${second.id}/decline`)
        .set('Authorization', invitee.auth)
        .expect(204);
      expect(
        (
          await http()
            .get('/api/v1/me/organizations')
            .set('Authorization', invitee.auth)
            .expect(200)
        ).body,
      ).toEqual([]);
    });

    it('protects owners: admins cannot manage them and the last owner cannot leave', async () => {
      const owner = await newUser();
      const { organization } = await createOrganization(owner.auth);
      const admin = await addMember(owner.auth, organization.id, 'admin');
      const base = `/api/v1/organizations/${organization.id}`;

      await invite(admin.auth, organization.id, {
        contactKind: 'email',
        destination: `o-${randomUUID()}@example.com`,
        role: 'owner',
      }).expect(403);
      await http()
        .patch(`${base}/members/${owner.user.id}`)
        .set('Authorization', admin.auth)
        .send({ role: 'driver' })
        .expect(403);
      await http()
        .delete(`${base}/members/${owner.user.id}`)
        .set('Authorization', admin.auth)
        .expect(403);

      const lastOwner = await http()
        .patch(`${base}/members/${owner.user.id}`)
        .set('Authorization', owner.auth)
        .send({ role: 'admin' })
        .expect(409);
      expect(lastOwner.body.error.code).toBe('CONFLICT');

      // Promote the admin to owner; now the original owner may step down.
      await http()
        .patch(`${base}/members/${admin.user.id}`)
        .set('Authorization', owner.auth)
        .send({ role: 'owner' })
        .expect(204);
      await http()
        .patch(`${base}/members/${owner.user.id}`)
        .set('Authorization', owner.auth)
        .send({ role: 'admin' })
        .expect(204);

      const dispatcher = await addMember(admin.auth, organization.id, 'dispatcher');
      await http()
        .delete(`${base}/members/${dispatcher.user.id}`)
        .set('Authorization', owner.auth)
        .expect(204);
      await http().get(base).set('Authorization', dispatcher.auth).expect(404);
    });

    it('lets only owners appoint, change or remove administrators', async () => {
      const owner = await newUser();
      const { organization } = await createOrganization(owner.auth);
      const base = `/api/v1/organizations/${organization.id}`;
      const admin = await addMember(owner.auth, organization.id, 'admin');
      const otherAdmin = await addMember(owner.auth, organization.id, 'admin');
      const dispatcher = await addMember(admin.auth, organization.id, 'dispatcher');
      const reason = (res: { body: { error: { reason?: string } } }) => res.body.error.reason;

      // An admin manages the operating staff…
      await http()
        .patch(`${base}/members/${dispatcher.user.id}`)
        .set('Authorization', admin.auth)
        .send({ role: 'ticket_agent' })
        .expect(204);
      // …but never appoints, demotes or removes administrators.
      expect(
        reason(
          await invite(admin.auth, organization.id, {
            contactKind: 'email',
            destination: `a-${randomUUID()}@example.com`,
            role: 'admin',
          }).expect(403),
        ),
      ).toBe('MANAGE_ADMINS_OWNER_ONLY');
      expect(
        reason(
          await http()
            .patch(`${base}/members/${dispatcher.user.id}`)
            .set('Authorization', admin.auth)
            .send({ role: 'admin' })
            .expect(403),
        ),
      ).toBe('MANAGE_ADMINS_OWNER_ONLY');
      await http()
        .patch(`${base}/members/${otherAdmin.user.id}`)
        .set('Authorization', admin.auth)
        .send({ role: 'driver' })
        .expect(403);
      await http()
        .delete(`${base}/members/${otherAdmin.user.id}`)
        .set('Authorization', admin.auth)
        .expect(403);
      // The owner can.
      await http()
        .patch(`${base}/members/${otherAdmin.user.id}`)
        .set('Authorization', owner.auth)
        .send({ role: 'dispatcher' })
        .expect(204);
      await http()
        .delete(`${base}/members/${admin.user.id}`)
        .set('Authorization', owner.auth)
        .expect(204);
    });
  });

  describe('accountant, supervisor and reports', () => {
    it('gives each role its slice: money, yard operations or occupancy', async () => {
      const owner = await newUser();
      const { organization } = await createOrganization(owner.auth);
      const base = `/api/v1/organizations/${organization.id}`;
      const reviewer = await newUser();
      await makeReviewer(reviewer.user.id);
      await http()
        .post(`/api/v1/admin/organizations/${organization.id}/review`)
        .set('Authorization', reviewer.auth)
        .send({ decision: 'approve' })
        .expect(200);
      const [accountant, supervisor, dispatcher, inspector] = [
        await addMember(owner.auth, organization.id, 'accountant'),
        await addMember(owner.auth, organization.id, 'supervisor'),
        await addMember(owner.auth, organization.id, 'dispatcher'),
        await addMember(owner.auth, organization.id, 'inspector'),
      ];
      const today = new Date(Date.now() - 4 * 3_600_000).toISOString().slice(0, 10);
      const status = async (auth: string, method: 'get' | 'post', path: string, body?: object) =>
        (await http()[method](`${base}${path}`).set('Authorization', auth).send(body)).status;
      const checks: [string, string, 'get' | 'post', string, number][] = [
        // Accountant: money and reports, no operations or team.
        ['contador', accountant.auth, 'get', '/settlement', 200],
        ['contador', accountant.auth, 'get', '/payment-accounts', 200],
        ['contador', accountant.auth, 'get', `/reports/sales?from=${today}&to=${today}`, 200],
        ['contador', accountant.auth, 'get', `/dispatch?date=${today}`, 403],
        ['contador', accountant.auth, 'post', '/invitations', 403],
        // Supervisor: dispatch, ticket checks and occupancy, no money.
        ['supervisor', supervisor.auth, 'get', `/dispatch?date=${today}`, 200],
        ['supervisor', supervisor.auth, 'get', `/reports/occupancy?from=${today}&to=${today}`, 200],
        ['supervisor', supervisor.auth, 'get', `/reports/sales?from=${today}&to=${today}`, 403],
        ['supervisor', supervisor.auth, 'get', '/settlement', 403],
        ['supervisor', supervisor.auth, 'post', '/tickets/validate', 400],
        // Dispatcher: occupancy (reports.view) but not sales; inspector: neither.
        [
          'despachador',
          dispatcher.auth,
          'get',
          `/reports/occupancy?from=${today}&to=${today}`,
          200,
        ],
        ['despachador', dispatcher.auth, 'get', `/reports/sales?from=${today}&to=${today}`, 403],
        ['inspector', inspector.auth, 'get', `/reports/occupancy?from=${today}&to=${today}`, 403],
      ];
      const mismatches: string[] = [];
      for (const [who, auth, method, path, expected] of checks) {
        const got = await status(auth, method, path, method === 'post' ? {} : undefined);
        if (got !== expected) mismatches.push(`${who} ${method} ${path}: ${got} ≠ ${expected}`);
      }
      expect(mismatches).toEqual([]);

      // Roles exist only where they make sense: no supervisor in a taxi line.
      const line = await createOrganization(owner.auth, 'taxi_line');
      await invite(owner.auth, line.organization.id, {
        contactKind: 'email',
        destination: `s-${randomUUID()}@example.com`,
        role: 'supervisor',
      }).expect(400);
      await invite(owner.auth, line.organization.id, {
        contactKind: 'email',
        destination: `c-${randomUUID()}@example.com`,
        role: 'accountant',
      }).expect(201);
    });
  });

  describe('access codes (ADR-061)', () => {
    it('lets a driver without e-mail join with a one-use code, and gives a new code for a lost phone', async () => {
      const db = app.get(DatabaseService).db;
      const owner = await newUser();
      const { organization } = await createOrganization(owner.auth);
      const base = `/api/v1/organizations/${organization.id}`;
      const create = (body: object, auth = owner.auth) =>
        http().post(`${base}/access-codes`).set('Authorization', auth).send(body);
      const use = (code: string) =>
        http()
          .post('/api/v1/auth/access-code')
          .send({ code, client: 'transport', acceptTerms: true });
      const jose = { firstName: 'José', lastName: 'Rodríguez' };

      // Only whoever manages the team creates codes, and only with a name.
      await create(jose, (await newUser()).auth).expect(404);
      await create({ firstName: '', lastName: 'x' }).expect(400);
      const made = (await create(jose).expect(201)).body as CreatedAccessCode;
      expect(made.code).toMatch(/^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/);
      expect(made).toMatchObject({ status: 'pending', userId: null });

      // The list never shows the code, and the database keeps only its HMAC.
      const listed = (
        await http().get(`${base}/access-codes`).set('Authorization', owner.auth).expect(200)
      ).body as AccessCode[];
      expect(listed.map((c) => c.id)).toEqual([made.id]);
      expect(JSON.stringify(listed)).not.toContain(made.code.replace('-', ''));
      const [stored] = await db.select().from(accessCodes).where(eq(accessCodes.id, made.id));
      expect(stored!.codeHash).not.toContain(made.code.replace('-', ''));

      // Signing in: wrong code, missing consent, then the real one (any case, with or without dash).
      await use('AAAA-AAAA').expect(401);
      await http()
        .post('/api/v1/auth/access-code')
        .send({ code: made.code, client: 'transport' })
        .expect(400);
      const joined = (await use(made.code.toLowerCase().replace('-', '')).expect(200))
        .body as AuthResponse;
      expect(joined.user).toMatchObject({ ...jose, email: null, phone: null, guest: false });
      await use(made.code).expect(401);
      const driverAuth = `Bearer ${joined.tokens.accessToken}`;
      const memberships = (
        await http().get('/api/v1/me/organizations').set('Authorization', driverAuth).expect(200)
      ).body as OrganizationMembershipSummary[];
      expect(memberships).toMatchObject([
        { role: 'driver', organization: { id: organization.id } },
      ]);
      await create(jose, driverAuth).expect(403);
      const members = (
        await http().get(`${base}/members`).set('Authorization', owner.auth).expect(200)
      ).body as OrganizationMember[];
      expect(members.find((m) => m.userId === joined.user.id)).toMatchObject({
        role: 'driver',
        email: null,
        codeOnly: true,
      });
      expect(members.find((m) => m.userId === owner.user.id)!.codeOnly).toBe(false);

      // A lost phone: a new code for the same account closes the old session.
      expect((await create({ ...jose, userId: owner.user.id }).expect(409)).body.error.reason).toBe(
        'ACCESS_CODE_NOT_FOR_DRIVER',
      );
      const again = (await create({ ...jose, userId: joined.user.id }).expect(201))
        .body as CreatedAccessCode;
      expect(again.userId).toBe(joined.user.id);
      const second = (await use(again.code).expect(200)).body as AuthResponse;
      expect(second.user.id).toBe(joined.user.id);
      await http().get('/api/v1/me').set('Authorization', driverAuth).expect(401);
      await http()
        .get('/api/v1/me')
        .set('Authorization', `Bearer ${second.tokens.accessToken}`)
        .expect(200);

      // A pending code can be revoked; a used one cannot; an expired one does not work.
      const revoked = (await create({ firstName: 'Ana', lastName: 'Pérez' }).expect(201))
        .body as CreatedAccessCode;
      await http()
        .delete(`${base}/access-codes/${revoked.id}`)
        .set('Authorization', owner.auth)
        .expect(204);
      await use(revoked.code).expect(401);
      await http()
        .delete(`${base}/access-codes/${made.id}`)
        .set('Authorization', owner.auth)
        .expect(404);
      const old = (await create({ firstName: 'Luis', lastName: 'Gómez' }).expect(201))
        .body as CreatedAccessCode;
      await db
        .update(accessCodes)
        .set({ expiresAt: new Date(Date.now() - 1000) })
        .where(eq(accessCodes.id, old.id));
      await use(old.code).expect(401);
      const statuses = (
        await http().get(`${base}/access-codes`).set('Authorization', owner.auth).expect(200)
      ).body as AccessCode[];
      expect(statuses.map((c) => c.status).sort()).toEqual(
        ['expired', 'revoked', 'used', 'used'].sort(),
      );
    });

    it('is only for roles the company type has: a terminal has no drivers', async () => {
      const owner = await newUser();
      const { organization } = await createOrganization(owner.auth, 'terminal');
      await http()
        .post(`/api/v1/organizations/${organization.id}/access-codes`)
        .set('Authorization', owner.auth)
        .send({ firstName: 'José', lastName: 'Rodríguez' })
        .expect(400);
    });
  });

  describe('organization status', () => {
    it('lets only active organizations operate; others keep read access', async () => {
      const owner = await newUser();
      const { organization } = await createOrganization(owner.auth);
      const base = `/api/v1/organizations/${organization.id}`;
      const reviewer = await newUser();
      await makeReviewer(reviewer.user.id);
      const operate = () =>
        http().post(`${base}/cash-sales`).set('Authorization', owner.auth).send({});
      const validate = () =>
        http()
          .post(`${base}/tickets/validate`)
          .set('Authorization', owner.auth)
          .send({ bookingCode: 'VTP-ABC123', seatNumber: '1' });
      const today = new Date(Date.now() - 4 * 3_600_000).toISOString().slice(0, 10);
      const notActive = (res: { body: { error: { reason?: string } } }) =>
        expect(res.body.error.reason).toBe('ORGANIZATION_NOT_ACTIVE');

      // In review: set-up and reading work, operating does not.
      notActive(await operate().expect(409));
      notActive(await validate().expect(409));
      await http()
        .get(`${base}/dispatch`)
        .query({ date: today })
        .set('Authorization', owner.auth)
        .expect(200);
      await http().get(`${base}/vehicles`).set('Authorization', owner.auth).expect(200);

      // Approved: the same calls get past the status check (and fail on their own validation).
      await http()
        .post(`/api/v1/admin/organizations/${organization.id}/review`)
        .set('Authorization', reviewer.auth)
        .send({ decision: 'approve' })
        .expect(200);
      await operate().expect(400);
      await validate().expect(404);

      // Suspended: operating stops again.
      await http()
        .post(`/api/v1/admin/organizations/${organization.id}/review`)
        .set('Authorization', reviewer.auth)
        .send({ decision: 'suspend', notes: 'Documentos vencidos' })
        .expect(200);
      notActive(await operate().expect(409));
      await http()
        .get(`${base}/dispatch`)
        .query({ date: today })
        .set('Authorization', owner.auth)
        .expect(200);
    });
  });

  describe('platform review', () => {
    it('restricts the review queue to platform staff and enforces valid transitions', async () => {
      const owner = await newUser();
      const { organization } = await createOrganization(owner.auth, 'terminal');
      await http().get('/api/v1/admin/organizations').set('Authorization', owner.auth).expect(403);

      const reviewer = await newUser();
      await makeReviewer(reviewer.user.id);
      const queue = await http()
        .get('/api/v1/admin/organizations')
        .set('Authorization', reviewer.auth)
        .expect(200);
      expect(queue.body.map((o: { id: string }) => o.id)).toContain(organization.id);

      const review = (body: object) =>
        http()
          .post(`/api/v1/admin/organizations/${organization.id}/review`)
          .set('Authorization', reviewer.auth)
          .send(body);
      await review({ decision: 'reject' }).expect(400);
      await review({ decision: 'suspend', notes: 'x' }).expect(409);
      const approved = await review({ decision: 'approve' }).expect(200);
      expect(approved.body.status).toBe('active');
      await review({ decision: 'approve' }).expect(409);
      const suspended = await review({ decision: 'suspend', notes: 'Documentos vencidos' }).expect(
        200,
      );
      expect(suspended.body.status).toBe('suspended');
      // The owner heard about both decisions.
      await app.get(NotificationsService).settled();
      const ownerNotices = await app
        .get(DatabaseService)
        .db.select({ kind: notifications.kind, channel: notifications.channel })
        .from(notifications)
        .where(eq(notifications.userId, owner.user.id));
      expect(ownerNotices).toEqual([
        { kind: 'organization_reviewed', channel: 'email' },
        { kind: 'organization_reviewed', channel: 'email' },
      ]);

      const [membership] = (
        await http().get('/api/v1/me/organizations').set('Authorization', owner.auth).expect(200)
      ).body as OrganizationMembershipSummary[];
      expect(membership!.organization.status).toBe('suspended');
    });
  });
});
