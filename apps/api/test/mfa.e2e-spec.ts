import { randomBytes, randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import type { AuthResponse, MfaRecoveryCodesResponse, MfaSetupResponse } from '@vtp/shared-types';
import { eq } from 'drizzle-orm';
import request from 'supertest';
import { DatabaseService } from '../src/database/database.service.js';
import { decryptTotpSecret, generateTotpCode } from '../src/modules/identity/crypto/mfa-crypto.js';
import { users } from '../src/modules/identity/identity.schema.js';

const expectDatabase = process.env.E2E_EXPECT_DATABASE === 'true';
const PASSWORD = 'una-clave-larga-y-segura';

describe.runIf(expectDatabase)('Two-step verification (e2e, ADR-352)', () => {
  let app: NestExpressApplication;
  const key = randomBytes(32);
  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    process.env.AUTH_RATE_LIMIT_MAX = '1000';
    process.env.MFA_ENCRYPTION_KEY = key.toString('base64');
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

  const bearer = (auth: AuthResponse) => `Bearer ${auth.tokens.accessToken}`;

  async function newAccount() {
    const email = `mfa-${randomUUID()}@example.com`;
    const res = await http()
      .post('/api/v1/auth/register')
      .send({
        email,
        password: PASSWORD,
        firstName: 'Ana',
        lastName: 'Pérez',
        client: 'web',
        acceptTerms: true,
      })
      .expect(201);
    return { email, auth: res.body as AuthResponse };
  }
  const login = async (email: string) =>
    (
      await http()
        .post('/api/v1/auth/login')
        .send({ email, password: PASSWORD, client: 'web' })
        .expect(200)
    ).body as AuthResponse;

  async function liveCode(userId: string): Promise<string> {
    const { db } = app.get(DatabaseService);
    const [row] = await db.select().from(users).where(eq(users.id, userId));
    return generateTotpCode(decryptTotpSecret(row!.mfaSecretEncrypted!, key));
  }

  it('turns on with a first code, locks new sessions until they pass it, and turns off', async () => {
    const { email, auth } = await newAccount();
    const status = (a: AuthResponse) =>
      http().get('/api/v1/me/mfa').set('Authorization', bearer(a));
    expect((await status(auth).expect(200)).body).toMatchObject({
      available: true,
      enabled: false,
      recoveryCodesLeft: 0,
    });

    const setup = (
      await http().post('/api/v1/me/mfa/setup').set('Authorization', bearer(auth)).expect(200)
    ).body as MfaSetupResponse;
    expect(setup.otpauthUrl).toMatch(/^otpauth:\/\/totp\/VTP/);
    expect(setup.secret).toMatch(/^[A-Z2-7]{32}$/);

    // A wrong code does not turn it on.
    const wrong = await http()
      .post('/api/v1/me/mfa/enable')
      .set('Authorization', bearer(auth))
      .send({ code: '000000' })
      .expect(409);
    expect(wrong.body.error.reason).toBe('MFA_CODE_INVALID');

    const codes = (
      await http()
        .post('/api/v1/me/mfa/enable')
        .set('Authorization', bearer(auth))
        .send({ code: await liveCode(auth.user.id) })
        .expect(200)
    ).body as MfaRecoveryCodesResponse;
    expect(codes.recoveryCodes).toHaveLength(10);
    expect((await status(auth).expect(200)).body).toMatchObject({
      enabled: true,
      recoveryCodesLeft: 10,
    });
    // The session that enabled it is already unlocked.
    await http().get('/api/v1/me/sessions').set('Authorization', bearer(auth)).expect(200);

    // A new sign-in is flagged and limited to the profile and the verification.
    const second = await login(email);
    expect(second.mfaRequired).toBe(true);
    const blocked = await http()
      .get('/api/v1/me/sessions')
      .set('Authorization', bearer(second))
      .expect(403);
    expect(blocked.body.error.reason).toBe('MFA_REQUIRED');
    await http().get('/api/v1/me').set('Authorization', bearer(second)).expect(200);
    const bad = await http()
      .post('/api/v1/me/mfa/verify')
      .set('Authorization', bearer(second))
      .send({ code: '111111' })
      .expect(409);
    expect(bad.body.error.reason).toBe('MFA_CODE_INVALID');
    await http()
      .post('/api/v1/me/mfa/verify')
      .set('Authorization', bearer(second))
      .send({ code: await liveCode(auth.user.id) })
      .expect(204);
    await http().get('/api/v1/me/sessions').set('Authorization', bearer(second)).expect(200);

    // A recovery code works once.
    const third = await login(email);
    const recovery = codes.recoveryCodes[0]!;
    await http()
      .post('/api/v1/me/mfa/verify')
      .set('Authorization', bearer(third))
      .send({ code: recovery })
      .expect(204);
    const fourth = await login(email);
    await http()
      .post('/api/v1/me/mfa/verify')
      .set('Authorization', bearer(fourth))
      .send({ code: recovery })
      .expect(409);
    expect((await status(auth).expect(200)).body.recoveryCodesLeft).toBe(9);

    // Turning it off needs a code, and then sessions are never locked again.
    await http()
      .post('/api/v1/me/mfa/disable')
      .set('Authorization', bearer(auth))
      .send({ code: '000000' })
      .expect(409);
    await http()
      .post('/api/v1/me/mfa/disable')
      .set('Authorization', bearer(auth))
      .send({ code: await liveCode(auth.user.id) })
      .expect(204);
    expect((await login(email)).mfaRequired).toBeUndefined();
    expect((await status(auth).expect(200)).body).toMatchObject({
      enabled: false,
      recoveryCodesLeft: 0,
    });
  });

  it('stops guessing: five wrong codes lock the verification for a while', async () => {
    const { email, auth } = await newAccount();
    await http().post('/api/v1/me/mfa/setup').set('Authorization', bearer(auth)).expect(200);
    await http()
      .post('/api/v1/me/mfa/enable')
      .set('Authorization', bearer(auth))
      .send({ code: await liveCode(auth.user.id) })
      .expect(200);
    const pending = await login(email);
    for (let attempt = 0; attempt < 5; attempt += 1) {
      await http()
        .post('/api/v1/me/mfa/verify')
        .set('Authorization', bearer(pending))
        .send({ code: '000000' })
        .expect(409);
    }
    const locked = await http()
      .post('/api/v1/me/mfa/verify')
      .set('Authorization', bearer(pending))
      .send({ code: await liveCode(auth.user.id) })
      .expect(429);
    expect(locked.body.error.retryAfterSeconds).toBeGreaterThan(0);
  });

  it('tells a reopened session that it still has to pass the code (GET /me, ADR-366)', async () => {
    const { email, auth } = await newAccount();
    const setup = (
      await http().post('/api/v1/me/mfa/setup').set('Authorization', bearer(auth)).expect(200)
    ).body as MfaSetupResponse;
    expect(setup.secret).toBeTruthy();
    await http()
      .post('/api/v1/me/mfa/enable')
      .set('Authorization', bearer(auth))
      .send({ code: await liveCode(auth.user.id) })
      .expect(200);
    const me = (a: AuthResponse) => http().get('/api/v1/me').set('Authorization', bearer(a));
    expect((await me(auth).expect(200)).body.mfaPending).toBeUndefined();
    const second = await login(email);
    expect(second.mfaRequired).toBe(true);
    expect((await me(second).expect(200)).body.mfaPending).toBe(true);
    await http()
      .post('/api/v1/me/mfa/verify')
      .set('Authorization', bearer(second))
      .send({ code: await liveCode(auth.user.id) })
      .expect(204);
    expect((await me(second).expect(200)).body.mfaPending).toBeUndefined();
  });

  it('keeps platform staff out of everything but the set-up while an admin requires it (ADR-368)', async () => {
    const { db } = app.get(DatabaseService);
    const admin = (await newAccount()).auth;
    await db.update(users).set({ platformRole: 'admin' }).where(eq(users.id, admin.user.id));
    // An admin with two-step verification already on, so the policy never locks the admin out.
    await http().post('/api/v1/me/mfa/setup').set('Authorization', bearer(admin)).expect(200);
    await http()
      .post('/api/v1/me/mfa/enable')
      .set('Authorization', bearer(admin))
      .send({ code: await liveCode(admin.user.id) })
      .expect(200);
    const policy = (body?: { mfaRequired: boolean }) =>
      body
        ? http().put('/api/v1/admin/staff-security').set('Authorization', bearer(admin)).send(body)
        : http().get('/api/v1/admin/staff-security').set('Authorization', bearer(admin));
    // Off by default: the pilot does not use it.
    expect((await policy().expect(200)).body).toMatchObject({
      mfaRequired: false,
      mfaAvailable: true,
    });
    const { auth } = await newAccount();
    await db.update(users).set({ platformRole: 'support' }).where(eq(users.id, auth.user.id));
    const get = (path: string) => http().get(path).set('Authorization', bearer(auth));
    await get('/api/v1/me/sessions').expect(200);
    // An admin without it cannot require it: they would lock themselves out.
    const bare = (await newAccount()).auth;
    await db.update(users).set({ platformRole: 'admin' }).where(eq(users.id, bare.user.id));
    const refused = await http()
      .put('/api/v1/admin/staff-security')
      .set('Authorization', bearer(bare))
      .send({ mfaRequired: true })
      .expect(409);
    expect(refused.body.error.reason).toBe('MFA_ADMIN_FIRST');
    // Only admins change it.
    await http()
      .put('/api/v1/admin/staff-security')
      .set('Authorization', bearer(auth))
      .send({ mfaRequired: true })
      .expect(403);

    expect((await policy({ mfaRequired: true }).expect(200)).body.mfaRequired).toBe(true);
    // Everything else is closed, with a reason the apps can show…
    const blocked = await get('/api/v1/me/sessions').expect(403);
    expect(blocked.body.error.reason).toBe('MFA_SETUP_REQUIRED');
    // …but the profile, the status and the set-up stay open.
    await get('/api/v1/me').expect(200);
    await get('/api/v1/me/mfa').expect(200);
    await http().post('/api/v1/me/mfa/setup').set('Authorization', bearer(auth)).expect(200);
    await http()
      .post('/api/v1/me/mfa/enable')
      .set('Authorization', bearer(auth))
      .send({ code: await liveCode(auth.user.id) })
      .expect(200);
    // Turning it on opens the rest (the session that did it counts as verified).
    await get('/api/v1/me/sessions').expect(200);

    // Turned off again, someone without it is let through.
    const other = (await newAccount()).auth;
    await db.update(users).set({ platformRole: 'support' }).where(eq(users.id, other.user.id));
    await http().get('/api/v1/me/sessions').set('Authorization', bearer(other)).expect(403);
    await policy({ mfaRequired: false }).expect(200);
    await http().get('/api/v1/me/sessions').set('Authorization', bearer(other)).expect(200);
  });
});
