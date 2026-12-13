import { randomInt, randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import type {
  AuthResponse,
  IssuedStaffCredential,
  StaffCredential,
  StaffCredentialVerification,
} from '@vtp/shared-types';
import { and, eq } from 'drizzle-orm';
import request from 'supertest';
import { DatabaseService } from '../src/database/database.service.js';
import { auditEvents } from '../src/modules/audit/audit.schema.js';
import { users } from '../src/modules/identity/identity.schema.js';
import { applications } from '../src/modules/onboarding/onboarding.schema.js';
import { memberships } from '../src/modules/organizations/organizations.schema.js';

const expectDatabase = process.env.E2E_EXPECT_DATABASE === 'true';

/** Staff QR credentials (ADR-087): identity and standing, never permission. */
describe.runIf(expectDatabase)('Staff credentials (e2e)', () => {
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
          email: `cred-${name}-${run}@example.test`,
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

  it(
    'issues a hashed, revocable QR; readers see identity and standing; scanning grants nothing',
    { timeout: 30_000 },
    async () => {
      const db = app.get(DatabaseService).db;
      const admin = await register('admin');
      const owner = await register('dueno');
      const driver = await register('Dora');
      const inspector = await register('Ines');
      const outsider = await register('ajeno');
      await db.update(users).set({ platformRole: 'admin' }).where(eq(users.id, admin.user.id));

      const { organization } = (
        await http()
          .post('/api/v1/organizations')
          .set('Authorization', owner.auth)
          .send({
            type: 'bus_company',
            legalName: `Línea Credenciales ${run}`,
            rif: `J-${randomInt(10_000_000, 99_999_999)}-2`,
          })
          .expect(201)
      ).body as { organization: { id: string } };
      await http()
        .post(`/api/v1/admin/organizations/${organization.id}/review`)
        .set('Authorization', admin.auth)
        .send({ decision: 'approve' })
        .expect(200);
      const org = `/api/v1/organizations/${organization.id}`;
      await db.insert(memberships).values([
        { organizationId: organization.id, userId: driver.user.id, role: 'driver' },
        { organizationId: organization.id, userId: inspector.user.id, role: 'inspector' },
      ]);
      const issue = (who: { auth: string }) =>
        http()
          .post('/api/v1/me/credentials/staff')
          .set('Authorization', who.auth)
          .send({ organizationId: organization.id });
      const verify = (who: { auth: string }, qr: string, on = org) =>
        http().post(`${on}/credentials/staff/verify`).set('Authorization', who.auth).send({ qr });

      // --- A driver needs an approved identity check first; a stranger cannot get one at all.
      const refused = await issue(driver).expect(409);
      expect(refused.body.error.reason).toBe('IDENTITY_NOT_APPROVED_FOR_CREDENTIAL');
      await issue(outsider).expect(404);
      await db.insert(applications).values({
        userId: driver.user.id,
        status: 'approved',
        desiredRole: 'driver',
        firstName: 'Dora',
        lastName: 'Prueba',
        documentType: 'V',
        documentNumber: '12345678',
        birthDate: '1990-01-01',
      });

      // --- Issuing: the QR carries a random token only; the server keeps its hash.
      const issued = (await issue(driver).expect(201)).body as IssuedStaffCredential;
      expect(issued.qr).toMatch(/^VTPS1\.[A-Za-z0-9_-]{32}$/);
      expect(JSON.stringify(issued)).not.toContain('12345678');
      expect(issued.credential).toMatchObject({ status: 'active', role: 'driver' });
      const mine = (
        await http()
          .get('/api/v1/me/credentials/staff')
          .set('Authorization', driver.auth)
          .expect(200)
      ).body as StaffCredential[];
      expect(mine.map((c) => c.id)).toEqual([issued.credential.id]);
      expect(JSON.stringify(mine)).not.toContain(issued.qr.slice(6));

      // --- An inspector reads it: identity to compare with the person, no document number.
      const seen = await verify(inspector, issued.qr).expect(200);
      expect(seen.body as StaffCredentialVerification).toMatchObject({
        result: 'valid',
        fullName: 'Dora Prueba',
        role: 'driver',
        hasApprovedPhoto: false,
      });
      expect(JSON.stringify(seen.body)).not.toContain('12345678');
      // The owner can too; a driver cannot read credentials (no `credentials.verify`).
      await verify(owner, issued.qr).expect(200);
      await verify(driver, issued.qr).expect(403);
      // A terminal organization reads any line's credential, marked as from another one (ADR-090).
      const terminal = await register('terminal');
      const terminalOrg = (
        await http()
          .post('/api/v1/organizations')
          .set('Authorization', terminal.auth)
          .send({
            type: 'terminal',
            legalName: `Terminal Credenciales ${run}`,
            rif: `J-${randomInt(10_000_000, 99_999_999)}-4`,
          })
          .expect(201)
      ).body.organization.id as string;
      await http()
        .post(`/api/v1/admin/organizations/${terminalOrg}/review`)
        .set('Authorization', admin.auth)
        .send({ decision: 'approve' })
        .expect(200);
      // Platform staff read any organization's credential (ADR-092); others cannot.
      const platform = () =>
        http().post('/api/v1/admin/credentials/staff/verify').send({ qr: issued.qr });
      await platform().set('Authorization', terminal.auth).expect(403);
      const viaPlatform = await platform().set('Authorization', admin.auth).expect(200);
      expect(viaPlatform.body).toMatchObject({ result: 'valid', crossOrganization: true });
      const linkPath = (id: string) => `/api/v1/organizations/${id}/terminal-links`;
      await verify(terminal, issued.qr, `/api/v1/organizations/${terminalOrg}`).expect(404); // not linked
      await http()
        .post(linkPath(organization.id))
        .set('Authorization', owner.auth)
        .send({ terminalOrganizationId: terminalOrg })
        .expect(201);
      const [pending] = (
        await http().get(linkPath(terminalOrg)).set('Authorization', terminal.auth).expect(200)
      ).body as { id: string }[];
      await http()
        .post(`${linkPath(terminalOrg)}/${pending!.id}/accept`)
        .set('Authorization', terminal.auth)
        .expect(204);
      const viaTerminal = await verify(
        terminal,
        issued.qr,
        `/api/v1/organizations/${terminalOrg}`,
      ).expect(200);
      expect(viaTerminal.body).toMatchObject({ result: 'valid', crossOrganization: true });
      expect(seen.body.crossOrganization).toBe(false);
      // Strangers, other organizations' readers, junk and ticket codes get 404 / 403.
      await verify(outsider, issued.qr).expect(404);
      await verify(inspector, 'VTPS1.' + 'a'.repeat(32)).expect(404);
      await verify(inspector, 'VTP1.' + randomUUID()).expect(404);
      // Every scan is audited with the reader and the result.
      const scans = await db
        .select()
        .from(auditEvents)
        .where(
          and(
            eq(auditEvents.action, 'staff_credential.verified'),
            eq(auditEvents.targetId, issued.credential.id),
          ),
        );
      expect(scans.map((s) => s.actorUserId).sort()).toEqual(
        [inspector.user.id, owner.user.id, terminal.user.id, admin.user.id].sort(),
      );
      expect(scans[0]!.metadata).toMatchObject({ result: 'valid' });
      expect(
        scans.filter((s) => (s.metadata as { crossOrganization?: boolean }).crossOrganization),
      ).toHaveLength(2); // the linked terminal and platform staff

      // --- Renewing revokes the previous code; the manager can list and revoke.
      const renewed = (await issue(driver).expect(201)).body as IssuedStaffCredential;
      expect((await verify(inspector, issued.qr).expect(200)).body.result).toBe('revoked');
      expect((await verify(inspector, renewed.qr).expect(200)).body.result).toBe('valid');
      await http().get(`${org}/credentials/staff`).set('Authorization', inspector.auth).expect(403);
      const listed = (
        await http().get(`${org}/credentials/staff`).set('Authorization', owner.auth).expect(200)
      ).body as (StaffCredential & { fullName: string })[];
      expect(listed.find((c) => c.id === renewed.credential.id)?.fullName).toBe('Dora Prueba');
      await http()
        .post(`${org}/credentials/staff/${renewed.credential.id}/revoke`)
        .set('Authorization', owner.auth)
        .send({ reason: 'ended contract' })
        .expect(204);
      expect((await verify(inspector, renewed.qr).expect(200)).body.result).toBe('revoked');

      // --- The owner of a lost phone revokes their own; leaving the organization makes it inactive.
      const third = (await issue(driver).expect(201)).body as IssuedStaffCredential;
      await db
        .delete(memberships)
        .where(
          and(
            eq(memberships.userId, driver.user.id),
            eq(memberships.organizationId, organization.id),
          ),
        );
      expect((await verify(inspector, third.qr).expect(200)).body.result).toBe('inactive');
      await http()
        .post(`/api/v1/me/credentials/staff/${third.credential.id}/revoke`)
        .set('Authorization', driver.auth)
        .expect(204);
      expect((await verify(inspector, third.qr).expect(200)).body.result).toBe('revoked');
      // Someone else's credential cannot be revoked by another account.
      await http()
        .post(`/api/v1/me/credentials/staff/${third.credential.id}/revoke`)
        .set('Authorization', outsider.auth)
        .expect(404);
    },
  );
});
