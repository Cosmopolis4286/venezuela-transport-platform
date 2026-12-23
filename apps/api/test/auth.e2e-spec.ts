import { randomInt, randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { LEGAL_VERSION, type AuthResponse, type OtpChallengeResponse } from '@vtp/shared-types';
import { eq } from 'drizzle-orm';
import request from 'supertest';
import { DatabaseService } from '../src/database/database.service.js';
import { users } from '../src/modules/identity/identity.schema.js';
import { pushDevices } from '../src/modules/notifications/notifications.schema.js';
import type { OtpMessage, OtpSender } from '../src/modules/identity/otp/otp-sender.js';

// Full sign-in flows against the real database (run `pnpm db:migrate` first).
const expectDatabase = process.env.E2E_EXPECT_DATABASE === 'true';

/** Captures codes instead of delivering them. */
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

const uniqueEmail = () => `e2e-${randomUUID()}@example.com`;
/** Random Venezuelan mobile in local format, and its E.164 form. */
const uniquePhone = () => {
  const digits = String(randomInt(1_000_000, 9_999_999));
  return { local: `0412-${digits}`, e164: `+58412${digits}` };
};
const PASSWORD = 'una-clave-larga-y-segura';

describe.runIf(expectDatabase)('Authentication (e2e)', () => {
  let app: NestExpressApplication;
  const otp = new CapturingOtpSender();
  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    // ConfigModule reads the environment on first import of AppModule (imports are hoisted).
    process.env.AUTH_RATE_LIMIT_MAX = '1000';
    process.env.OTP_RESEND_SECONDS = '0';
    process.env.OTP_MAX_PER_HOUR = '5';
    const { AppModule } = await import('../src/app.module.js');
    const { configureApp } = await import('../src/app.setup.js');
    const { OTP_SENDER } = await import('../src/modules/identity/otp/otp-sender.js');
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(OTP_SENDER)
      .useValue(otp)
      .compile();
    app = moduleRef.createNestApplication<NestExpressApplication>();
    configureApp(app);
    await app.init();
  });

  afterAll(async () => {
    await app?.close();
  });

  const register = async (email = uniqueEmail()) => {
    const res = await http()
      .post('/api/v1/auth/register')
      .send({
        email,
        password: PASSWORD,
        firstName: 'María',
        lastName: 'Pérez',
        client: 'passenger',
        acceptTerms: true,
      })
      .expect(201);
    return { email, body: res.body as AuthResponse };
  };

  const otpLogin = async (destination: string, channel: 'sms' | 'email' = 'sms') => {
    const challenge = (
      await http().post('/api/v1/auth/otp/request').send({ channel, destination }).expect(202)
    ).body as OtpChallengeResponse;
    return challenge;
  };

  describe('e-mail + password', () => {
    it('registers, normalizes the e-mail and rejects duplicates', async () => {
      const email = uniqueEmail();
      const { body } = await register(email.toUpperCase());
      expect(body.user).toMatchObject({ email, emailVerified: false, firstName: 'María' });
      expect(body.tokens.accessToken).toMatch(/^vtp_at_/);
      expect(body.tokens.refreshToken).toMatch(/^vtp_rt_/);

      const dup = await http()
        .post('/api/v1/auth/register')
        .send({
          email,
          password: PASSWORD,
          firstName: 'A',
          lastName: 'B',
          client: 'web',
          acceptTerms: true,
        })
        .expect(409);
      expect(dup.body.error).toMatchObject({ code: 'CONFLICT', reason: 'EMAIL_TAKEN' });
    });

    it('rejects short passwords with field details', async () => {
      const res = await http()
        .post('/api/v1/auth/register')
        .send({
          email: uniqueEmail(),
          password: 'corta',
          firstName: 'A',
          lastName: 'B',
          client: 'web',
          acceptTerms: true,
        })
        .expect(400);
      expect(res.body.error.code).toBe('VALIDATION_FAILED');
      expect(res.body.error.details).toEqual(
        expect.arrayContaining([expect.objectContaining({ field: 'password' })]),
      );
      expect(JSON.stringify(res.body)).not.toContain('corta');
    });

    it('logs in, and gives the same error for a wrong password or unknown e-mail', async () => {
      const { email } = await register();
      const ok = await http()
        .post('/api/v1/auth/login')
        .send({ email, password: PASSWORD, client: 'web' })
        .expect(200);
      expect(ok.body.user.email).toBe(email);

      for (const attempt of [
        { email, password: 'clave-equivocada-123' },
        { email: uniqueEmail(), password: PASSWORD },
      ]) {
        const res = await http()
          .post('/api/v1/auth/login')
          .send({ ...attempt, client: 'web' })
          .expect(401);
        expect(res.body.error).toMatchObject({
          code: 'INVALID_CREDENTIALS',
          message: 'Invalid credentials',
        });
      }
    });
  });

  describe('sessions', () => {
    it('protects routes by default', async () => {
      const missing = await http().get('/api/v1/me').expect(401);
      expect(missing.body.error.code).toBe('UNAUTHORIZED');
      const invalid = await http()
        .get('/api/v1/me')
        .set('Authorization', 'Bearer vtp_at_nope')
        .expect(401);
      expect(invalid.body.error.code).toBe('SESSION_EXPIRED');
    });

    it('returns the profile', async () => {
      const { body } = await register();
      const auth = `Bearer ${body.tokens.accessToken}`;
      const me = await http().get('/api/v1/me').set('Authorization', auth).expect(200);
      expect(me.body.id).toBe(body.user.id);
      expect(me.body).toMatchObject({ firstName: 'María', lastName: 'Pérez' });
    });

    it('does not let a person change their name once it is set', async () => {
      const { body } = await register();
      const auth = `Bearer ${body.tokens.accessToken}`;
      const locked = await http()
        .patch('/api/v1/me')
        .set('Authorization', auth)
        .send({ firstName: 'Otra', lastName: 'Persona' })
        .expect(409);
      expect(locked.body.error.reason).toBe('NAME_LOCKED');
      // The same name is accepted, and nothing changed.
      await http()
        .patch('/api/v1/me')
        .set('Authorization', auth)
        .send({ firstName: body.user.firstName, lastName: body.user.lastName })
        .expect(200);
      const me = await http().get('/api/v1/me').set('Authorization', auth).expect(200);
      expect(me.body).toMatchObject({ firstName: body.user.firstName, lastName: 'Pérez' });
    });

    it('rotates tokens on refresh and revokes the session when a used refresh token is replayed', async () => {
      const { body } = await register();
      const first = body.tokens;

      const refreshed = (
        await http()
          .post('/api/v1/auth/refresh')
          .send({ refreshToken: first.refreshToken })
          .expect(200)
      ).body as AuthResponse;
      expect(refreshed.tokens.refreshToken).not.toBe(first.refreshToken);
      // The old access token stops working once rotated.
      await http()
        .get('/api/v1/me')
        .set('Authorization', `Bearer ${first.accessToken}`)
        .expect(401);
      await http()
        .get('/api/v1/me')
        .set('Authorization', `Bearer ${refreshed.tokens.accessToken}`)
        .expect(200);

      // Replaying the first refresh token (theft) kills the whole session.
      const replay = await http()
        .post('/api/v1/auth/refresh')
        .send({ refreshToken: first.refreshToken })
        .expect(401);
      expect(replay.body.error.code).toBe('SESSION_EXPIRED');
      await http()
        .post('/api/v1/auth/refresh')
        .send({ refreshToken: refreshed.tokens.refreshToken })
        .expect(401);
      await http()
        .get('/api/v1/me')
        .set('Authorization', `Bearer ${refreshed.tokens.accessToken}`)
        .expect(401);
    });

    it('logs out the current session only', async () => {
      const { email, body } = await register();
      const other = (
        await http()
          .post('/api/v1/auth/login')
          .send({ email, password: PASSWORD, client: 'web' })
          .expect(200)
      ).body as AuthResponse;

      await http()
        .post('/api/v1/auth/logout')
        .set('Authorization', `Bearer ${body.tokens.accessToken}`)
        .expect(204);
      await http()
        .get('/api/v1/me')
        .set('Authorization', `Bearer ${body.tokens.accessToken}`)
        .expect(401);
      await http()
        .get('/api/v1/me')
        .set('Authorization', `Bearer ${other.tokens.accessToken}`)
        .expect(200);
    });

    it('removes the phone from notices when its session ends, and only that one (ADR-071)', async () => {
      const { email, body } = await register();
      const other = (
        await http()
          .post('/api/v1/auth/login')
          .send({ email, password: PASSWORD, client: 'web' })
          .expect(200)
      ).body as AuthResponse;
      const device = (token: string) =>
        http()
          .post('/api/v1/me/push-devices')
          .set('Authorization', `Bearer ${token}`)
          .send({
            token: `ExponentPushToken[${randomUUID().slice(0, 12)}]`,
            app: 'passenger',
            platform: 'android',
            locale: 'es',
          })
          .expect(204);
      await device(body.tokens.accessToken);
      await device(other.tokens.accessToken);
      const db = app.get(DatabaseService).db;
      const count = async () =>
        (await db.select().from(pushDevices).where(eq(pushDevices.userId, body.user.id))).length;
      expect(await count()).toBe(2);

      await http()
        .post('/api/v1/auth/logout')
        .set('Authorization', `Bearer ${body.tokens.accessToken}`)
        .expect(204);
      expect(await count()).toBe(1);

      // A password reset signs out everywhere: no phone keeps getting this person's notices.
      const { SessionsService } = await import('../src/modules/identity/sessions.service.js');
      await app.get(SessionsService).revokeAll(body.user.id, 'password_reset');
      expect(await count()).toBe(0);
    });
  });

  describe('one-time codes', () => {
    it('signs in by phone, creating the account once, and codes are single-use', async () => {
      const phone = uniquePhone();
      const challenge = await otpLogin(phone.local);
      expect(challenge.destinationHint).toBe(`+58 *** ***${phone.e164.slice(-4)}`);

      const wrong = await http()
        .post('/api/v1/auth/otp/verify')
        .send({ challengeId: challenge.challengeId, code: '000000', client: 'passenger' });
      // 1-in-a-million chance the random code is 000000.
      if (otp.codeFor(phone.e164) !== '000000') {
        expect(wrong.status).toBe(400);
        expect(wrong.body.error.code).toBe('OTP_INVALID');
      }

      const code = otp.codeFor(phone.e164);
      const first = (
        await http()
          .post('/api/v1/auth/otp/verify')
          .send({ challengeId: challenge.challengeId, code, client: 'passenger' })
          .expect(200)
      ).body as AuthResponse;
      expect(first.user).toMatchObject({ phone: phone.e164, phoneVerified: true, email: null });

      const reused = await http()
        .post('/api/v1/auth/otp/verify')
        .send({ challengeId: challenge.challengeId, code, client: 'passenger' })
        .expect(400);
      expect(reused.body.error.code).toBe('OTP_INVALID');

      const again = await otpLogin(phone.e164);
      const second = (
        await http()
          .post('/api/v1/auth/otp/verify')
          .send({
            challengeId: again.challengeId,
            code: otp.codeFor(phone.e164),
            client: 'transport',
          })
          .expect(200)
      ).body as AuthResponse;
      expect(second.user.id).toBe(first.user.id);
    });

    it('signs in by e-mail code', async () => {
      const email = uniqueEmail();
      const challenge = await otpLogin(email, 'email');
      const res = await http()
        .post('/api/v1/auth/otp/verify')
        .send({ challengeId: challenge.challengeId, code: otp.codeFor(email), client: 'web' })
        .expect(200);
      expect(res.body.user).toMatchObject({ email, emailVerified: true });
    });

    it('locks a challenge after too many wrong attempts', async () => {
      const phone = uniquePhone();
      const challenge = await otpLogin(phone.local);
      const code = otp.codeFor(phone.e164);
      const wrongCode = code === '111111' ? '222222' : '111111';
      for (let i = 0; i < 5; i++) {
        await http()
          .post('/api/v1/auth/otp/verify')
          .send({ challengeId: challenge.challengeId, code: wrongCode, client: 'passenger' })
          .expect(400);
      }
      const locked = await http()
        .post('/api/v1/auth/otp/verify')
        .send({ challengeId: challenge.challengeId, code, client: 'passenger' })
        .expect(400);
      expect(locked.body.error.code).toBe('OTP_EXPIRED');
    });

    it('enforces the attempt limit under parallel guesses', async () => {
      const phone = uniquePhone();
      const challenge = await otpLogin(phone.local);
      const code = otp.codeFor(phone.e164);
      const wrongCode = code === '333333' ? '444444' : '333333';
      const results = await Promise.all(
        Array.from({ length: 10 }, () =>
          http()
            .post('/api/v1/auth/otp/verify')
            .send({ challengeId: challenge.challengeId, code: wrongCode, client: 'passenger' }),
        ),
      );
      const codes = results.map((r) => r.body.error.code);
      expect(codes.filter((c) => c === 'OTP_INVALID')).toHaveLength(5);
      expect(codes.filter((c) => c === 'OTP_EXPIRED')).toHaveLength(5);
      // Even the right code is refused once the limit is reached.
      const res = await http()
        .post('/api/v1/auth/otp/verify')
        .send({ challengeId: challenge.challengeId, code, client: 'passenger' })
        .expect(400);
      expect(res.body.error.code).toBe('OTP_EXPIRED');
    });

    it('enforces the hourly issuance limit under concurrent requests', async () => {
      const phone = uniquePhone();
      const results = await Promise.all(
        Array.from({ length: 6 }, () =>
          http()
            .post('/api/v1/auth/otp/request')
            .send({ channel: 'sms', destination: phone.local }),
        ),
      );

      expect(results.filter((result) => result.status === 202)).toHaveLength(5);
      expect(results.filter((result) => result.status === 429)).toHaveLength(1);
      expect(otp.sent.filter((message) => message.destination === phone.e164)).toHaveLength(5);
    });

    it('rejects invalid destinations', async () => {
      const res = await http()
        .post('/api/v1/auth/otp/request')
        .send({ channel: 'sms', destination: '123' })
        .expect(400);
      expect(res.body.error.code).toBe('VALIDATION_FAILED');
    });
  });

  describe('contact verification', () => {
    it('adds a verified phone to an e-mail account and refuses a phone owned by someone else', async () => {
      const { body } = await register();
      const auth = `Bearer ${body.tokens.accessToken}`;
      const phone = uniquePhone();

      const challenge = (
        await http()
          .post('/api/v1/me/contact-verification/request')
          .set('Authorization', auth)
          .send({ channel: 'whatsapp', destination: phone.local })
          .expect(202)
      ).body as OtpChallengeResponse;
      const verified = await http()
        .post('/api/v1/me/contact-verification/confirm')
        .set('Authorization', auth)
        .send({ challengeId: challenge.challengeId, code: otp.codeFor(phone.e164) })
        .expect(200);
      expect(verified.body).toMatchObject({ phone: phone.e164, phoneVerified: true });

      // A second account cannot claim the same phone.
      const other = await register();
      const otherAuth = `Bearer ${other.body.tokens.accessToken}`;
      const second = (
        await http()
          .post('/api/v1/me/contact-verification/request')
          .set('Authorization', otherAuth)
          .send({ channel: 'sms', destination: phone.e164 })
          .expect(202)
      ).body as OtpChallengeResponse;
      const conflict = await http()
        .post('/api/v1/me/contact-verification/confirm')
        .set('Authorization', otherAuth)
        .send({ challengeId: second.challengeId, code: otp.codeFor(phone.e164) })
        .expect(409);
      expect(conflict.body.error.code).toBe('CONFLICT');
    });

    it('does not accept a login code as a verification code', async () => {
      const { body } = await register();
      const phone = uniquePhone();
      const challenge = await otpLogin(phone.local);
      const res = await http()
        .post('/api/v1/me/contact-verification/confirm')
        .set('Authorization', `Bearer ${body.tokens.accessToken}`)
        .send({ challengeId: challenge.challengeId, code: otp.codeFor(phone.e164) })
        .expect(400);
      expect(res.body.error.code).toBe('OTP_INVALID');
    });
  });
  describe('security of the account', () => {
    const NEW_PASSWORD = 'clave-nueva-bien-larga';

    it('changes the password, closes the other sessions and lists them', async () => {
      const { email, body } = await register();
      const here = `Bearer ${body.tokens.accessToken}`;
      const other = (
        await http()
          .post('/api/v1/auth/login')
          .send({ email, password: PASSWORD, client: 'web' })
          .expect(200)
      ).body as AuthResponse;
      const there = `Bearer ${other.tokens.accessToken}`;

      const listed = await http().get('/api/v1/me/sessions').set('Authorization', here).expect(200);
      expect(listed.body.hasPassword).toBe(true);
      expect(listed.body.sessions).toHaveLength(2);
      expect(listed.body.sessions.filter((s: { current: boolean }) => s.current)).toHaveLength(1);

      // Wrong or missing current password, and a short new one, change nothing.
      const wrong = await http()
        .put('/api/v1/me/password')
        .set('Authorization', here)
        .send({ currentPassword: 'no-es-la-clave', newPassword: NEW_PASSWORD })
        .expect(409);
      expect(wrong.body.error.reason).toBe('WRONG_PASSWORD');
      await http()
        .put('/api/v1/me/password')
        .set('Authorization', here)
        .send({ newPassword: NEW_PASSWORD })
        .expect(409);
      await http()
        .put('/api/v1/me/password')
        .set('Authorization', here)
        .send({ currentPassword: PASSWORD, newPassword: 'corta' })
        .expect(400);

      const changed = await http()
        .put('/api/v1/me/password')
        .set('Authorization', here)
        .send({ currentPassword: PASSWORD, newPassword: NEW_PASSWORD })
        .expect(200);
      expect(changed.body.closedSessions).toBe(1);
      await http().get('/api/v1/me').set('Authorization', here).expect(200);
      await http().get('/api/v1/me').set('Authorization', there).expect(401);
      await http()
        .post('/api/v1/auth/login')
        .send({ email, password: PASSWORD, client: 'web' })
        .expect(401);
      await http()
        .post('/api/v1/auth/login')
        .send({ email, password: NEW_PASSWORD, client: 'web' })
        .expect(200);
    });

    it('closes one session or all the others, never someone else’s', async () => {
      const { email, body } = await register();
      const here = `Bearer ${body.tokens.accessToken}`;
      const login = async () =>
        (
          await http()
            .post('/api/v1/auth/login')
            .send({ email, password: PASSWORD, client: 'web' })
            .expect(200)
        ).body as AuthResponse;
      const second = await login();
      await login();

      const listed = (await http().get('/api/v1/me/sessions').set('Authorization', here)).body;
      const secondId = listed.sessions.find((s: { current: boolean; id: string }) => !s.current)
        .id as string;
      const current = listed.sessions.find((s: { current: boolean }) => s.current).id as string;
      await http().delete(`/api/v1/me/sessions/${current}`).set('Authorization', here).expect(409);
      await http().delete(`/api/v1/me/sessions/${secondId}`).set('Authorization', here).expect(204);
      await http().delete(`/api/v1/me/sessions/${secondId}`).set('Authorization', here).expect(404);

      // Another account cannot close these.
      const stranger = (await register()).body as AuthResponse;
      await http()
        .delete(`/api/v1/me/sessions/${current}`)
        .set('Authorization', `Bearer ${stranger.tokens.accessToken}`)
        .expect(404);

      const closed = await http()
        .post('/api/v1/me/sessions/close-others')
        .set('Authorization', here)
        .expect(200);
      expect(closed.body.closedSessions).toBeGreaterThanOrEqual(1);
      await http()
        .get('/api/v1/me')
        .set('Authorization', `Bearer ${second.tokens.accessToken}`)
        .expect(401);
      await http().get('/api/v1/me').set('Authorization', here).expect(200);
    });
  });

  describe('forgotten password', () => {
    const forgot = (email: string) => http().post('/api/v1/auth/password/forgot').send({ email });
    const reset = (body: object) => http().post('/api/v1/auth/password/reset').send(body);
    const NEW_PASSWORD = 'otra-clave-nueva-y-larga';

    it('e-mails a code, sets the new password, signs in and signs out the other sessions', async () => {
      const { email, body } = await register();
      const oldAuth = `Bearer ${body.tokens.accessToken}`;
      await http().get('/api/v1/me').set('Authorization', oldAuth).expect(200);

      const challenge = (await forgot(email.toUpperCase()).expect(202))
        .body as OtpChallengeResponse;
      expect(challenge).toMatchObject({ channel: 'email' });
      const sent = otp.sent.findLast((m) => m.destination === email)!;
      expect(sent.purpose).toBe('password_reset');

      // A login code is not a reset code, and a wrong code changes nothing.
      await reset({
        challengeId: challenge.challengeId,
        code: '000000',
        password: NEW_PASSWORD,
        client: 'web',
      }).expect(400);
      await reset({
        challengeId: challenge.challengeId,
        code: sent.code,
        password: 'corta',
        client: 'web',
      }).expect(400);

      const signedIn = (
        await reset({
          challengeId: challenge.challengeId,
          code: sent.code,
          password: NEW_PASSWORD,
          client: 'web',
        }).expect(200)
      ).body as AuthResponse;
      expect(signedIn.user).toMatchObject({ email, emailVerified: true });
      // Single use; the old session is gone; the old password no longer works, the new one does.
      await reset({
        challengeId: challenge.challengeId,
        code: sent.code,
        password: NEW_PASSWORD,
        client: 'web',
      }).expect(400);
      await http().get('/api/v1/me').set('Authorization', oldAuth).expect(401);
      await http()
        .post('/api/v1/auth/login')
        .send({ email, password: PASSWORD, client: 'web' })
        .expect(401);
      await http()
        .post('/api/v1/auth/login')
        .send({ email, password: NEW_PASSWORD, client: 'web' })
        .expect(200);
    });

    it('answers the same for an unknown e-mail, without sending anything', async () => {
      const email = uniqueEmail();
      const before = otp.sent.length;
      const challenge = (await forgot(email).expect(202)).body as OtpChallengeResponse;
      expect(Object.keys(challenge).sort()).toEqual(
        ['challengeId', 'channel', 'destinationHint', 'expiresAt', 'resendAvailableAt'].sort(),
      );
      expect(otp.sent.length).toBe(before);
      await reset({
        challengeId: challenge.challengeId,
        code: '123456',
        password: NEW_PASSWORD,
        client: 'web',
      }).expect(400);
      await forgot('no-es-un-correo').expect(400);
    });

    it('lets an account made with a code choose its first password', async () => {
      const email = uniqueEmail();
      const login = await otpLogin(email, 'email');
      await http()
        .post('/api/v1/auth/otp/verify')
        .send({ challengeId: login.challengeId, code: otp.codeFor(email), client: 'passenger' })
        .expect(200);
      const challenge = (await forgot(email).expect(202)).body as OtpChallengeResponse;
      await reset({
        challengeId: challenge.challengeId,
        code: otp.codeFor(email),
        password: NEW_PASSWORD,
        client: 'passenger',
      }).expect(200);
      await http()
        .post('/api/v1/auth/login')
        .send({ email, password: NEW_PASSWORD, client: 'passenger' })
        .expect(200);
    });
  });
  describe('terms and account deletion', () => {
    it('requires accepting the terms to register and records the version', async () => {
      const refused = await http()
        .post('/api/v1/auth/register')
        .send({
          email: uniqueEmail(),
          password: PASSWORD,
          firstName: 'A',
          lastName: 'B',
          client: 'web',
        })
        .expect(400);
      expect(refused.body.error.details).toEqual(
        expect.arrayContaining([expect.objectContaining({ field: 'acceptTerms' })]),
      );
      const { body } = await register();
      expect(body.user.termsVersion).toBe(LEGAL_VERSION);
    });

    it('records acceptance when signing in with a code, and re-acceptance of a new version', async () => {
      const email = uniqueEmail();
      const first = await otpLogin(email, 'email');
      const signedIn = (
        await http()
          .post('/api/v1/auth/otp/verify')
          .send({ challengeId: first.challengeId, code: otp.codeFor(email), client: 'passenger' })
          .expect(200)
      ).body as AuthResponse;
      expect(signedIn.user.termsVersion).toBeNull();
      const auth = `Bearer ${signedIn.tokens.accessToken}`;
      await http()
        .post('/api/v1/me/terms')
        .set('Authorization', auth)
        .send({ version: '2000-01-01' })
        .expect(409);
      const accepted = await http()
        .post('/api/v1/me/terms')
        .set('Authorization', auth)
        .send({ version: LEGAL_VERSION })
        .expect(200);
      expect(accepted.body.termsVersion).toBe(LEGAL_VERSION);

      const other = uniqueEmail();
      const second = await otpLogin(other, 'email');
      const withTerms = (
        await http()
          .post('/api/v1/auth/otp/verify')
          .send({
            challengeId: second.challengeId,
            code: otp.codeFor(other),
            client: 'passenger',
            acceptTerms: true,
          })
          .expect(200)
      ).body as AuthResponse;
      expect(withTerms.user.termsVersion).toBe(LEGAL_VERSION);
    });

    it('deletes the account: erases its data, ends its sessions, frees the e-mail', async () => {
      const { email, body } = await register();
      const auth = `Bearer ${body.tokens.accessToken}`;
      await http().delete('/api/v1/me').set('Authorization', auth).expect(204);
      await http().get('/api/v1/me').set('Authorization', auth).expect(401);
      await http()
        .post('/api/v1/auth/login')
        .send({ email, password: PASSWORD, client: 'web' })
        .expect(401);
      const db = app.get(DatabaseService).db;
      const [row] = await db.select().from(users).where(eq(users.id, body.user.id));
      expect(row).toMatchObject({
        status: 'deleted',
        email: null,
        phone: null,
        firstName: null,
        lastName: null,
        passwordHash: null,
      });
      expect(row!.deletedAt).not.toBeNull();
      // The e-mail can open a new, empty account.
      const again = await register(email);
      expect(again.body.user.id).not.toBe(body.user.id);
    });

    it('refuses while the person is the only owner of an organization', async () => {
      const { body } = await register();
      const auth = `Bearer ${body.tokens.accessToken}`;
      await http()
        .post('/api/v1/organizations')
        .set('Authorization', auth)
        .send({
          type: 'bus_company',
          legalName: `Dueña Única ${randomUUID()}`,
          rif: `J-${randomInt(10_000_000, 99_999_999)}-${randomInt(0, 9)}`,
        })
        .expect(201);
      const res = await http().delete('/api/v1/me').set('Authorization', auth).expect(409);
      expect(res.body.error.reason).toBe('ACCOUNT_OWNS_ORGANIZATION');
      await http().get('/api/v1/me').set('Authorization', auth).expect(200);
    });
  });
});
