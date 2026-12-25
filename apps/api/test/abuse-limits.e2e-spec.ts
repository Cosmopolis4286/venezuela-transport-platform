import { randomInt, randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request from 'supertest';

const expectDatabase = process.env.E2E_EXPECT_DATABASE === 'true';

/** Limits by account, address and booking code that survive rotating IPs (ADR-206). */
describe.runIf(expectDatabase)('Abuse limits (e2e)', () => {
  let app: NestExpressApplication;
  const http = () => request(app.getHttpServer());
  const run = randomUUID().slice(0, 8);
  const PASSWORD = 'una frase larga de prueba';
  /** A fresh visitor address per test: the API trusts one proxy hop in this file. */
  const ipOf = () => `10.${randomInt(1, 250)}.${randomInt(1, 250)}.${randomInt(1, 250)}`;

  beforeAll(async () => {
    process.env.AUTH_RATE_LIMIT_MAX = '1000';
    process.env.RATE_LIMIT_MAX = '10000';
    process.env.API_TRUST_PROXY_HOPS = '1';
    process.env.LOGIN_MAX_FAILURES = '3';
    process.env.OTP_MAX_PER_IP_HOUR = '2';
    process.env.OTP_RESEND_SECONDS = '0';
    process.env.OTP_MAX_PER_HOUR = '100';
    process.env.GUEST_MAX_PER_IP_HOUR = '2';
    const { AppModule } = await import('../src/app.module.js');
    const { configureApp } = await import('../src/app.setup.js');
    const { OTP_SENDER } = await import('../src/modules/identity/otp/otp-sender.js');
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(OTP_SENDER)
      .useValue({ send: async () => undefined })
      .compile();
    app = moduleRef.createNestApplication<NestExpressApplication>();
    configureApp(app);
    await app.init();
  });

  afterAll(async () => {
    await app?.close();
  });

  it('makes sign-in wait after repeated wrong passwords, whatever the IP, known account or not', async () => {
    const known = `limits-known-${run}@example.test`;
    await http()
      .post('/api/v1/auth/register')
      .set('X-Forwarded-For', ipOf())
      .send({
        email: known,
        password: PASSWORD,
        firstName: 'Límite',
        lastName: 'Prueba',
        client: 'web',
        acceptTerms: true,
      })
      .expect(201);
    for (const email of [known, `limits-unknown-${run}@example.test`]) {
      for (let attempt = 0; attempt < 3; attempt += 1) {
        const failed = await http()
          .post('/api/v1/auth/login')
          .set('X-Forwarded-For', ipOf())
          .send({ email, password: 'incorrecta', client: 'web' })
          .expect(401);
        // The client can warn before the lock: 3 failures lock, so 2, 1, 0 attempts are left (ADR-280).
        expect(failed.body.error.attemptsLeft).toBe(2 - attempt);
      }
      // Another IP, the right password: still waiting (a known account is not told apart).
      const blocked = await http()
        .post('/api/v1/auth/login')
        .set('X-Forwarded-For', ipOf())
        .send({ email, password: PASSWORD, client: 'web' })
        .expect(429);
      expect(blocked.body.error.code).toBe('RATE_LIMITED');
      // …and says for how long: within the lock window, and in the standard header too.
      expect(blocked.body.error.retryAfterSeconds).toBeGreaterThan(0);
      expect(blocked.body.error.retryAfterSeconds).toBeLessThanOrEqual(15 * 60);
      expect(Number(blocked.headers['retry-after'])).toBe(blocked.body.error.retryAfterSeconds);
    }
  });

  it('caps the codes one address asks for, whatever the destination', async () => {
    const ip = ipOf();
    const ask = (n: number) =>
      http()
        .post('/api/v1/auth/otp/request')
        .set('X-Forwarded-For', ip)
        .send({ channel: 'email', destination: `limits-otp-${n}-${run}@example.test` });
    await ask(1).expect(202);
    await ask(2).expect(202);
    await ask(3).expect(429);
    // Another address is not affected.
    await http()
      .post('/api/v1/auth/otp/request')
      .set('X-Forwarded-For', ipOf())
      .send({ channel: 'email', destination: `limits-otp-4-${run}@example.test` })
      .expect(202);
  });

  it('caps the guest sessions one address opens', async () => {
    const ip = ipOf();
    const open = () =>
      http()
        .post('/api/v1/auth/guest')
        .set('X-Forwarded-For', ip)
        .send({ client: 'web', acceptTerms: true });
    await open().expect(201);
    await open().expect(201);
    await open().expect(429);
    await http()
      .post('/api/v1/auth/guest')
      .set('X-Forwarded-For', ipOf())
      .send({ client: 'web', acceptTerms: true })
      .expect(201);
  });

  it('makes a booking code wait after repeated wrong ID numbers', async () => {
    const ip = ipOf();
    const lookup = (documentNumber: string) =>
      http()
        .post('/api/v1/bookings/lookup')
        .set('X-Forwarded-For', ip)
        .send({ code: 'VTP-ZZ9XQ4', documentNumber });
    for (let n = 0; n < 10; n += 1) await lookup(`V1000000${n}`).expect(404);
    const blocked = await lookup('V12345678').expect(429);
    expect(blocked.body.error.code).toBe('RATE_LIMITED');
  });

  it('does not let anybody lock a booking code, nor try codes without limit', async () => {
    const lookup = (code: string, documentNumber: string, ip: string) =>
      http()
        .post('/api/v1/bookings/lookup')
        .set('X-Forwarded-For', ip)
        .send({ code, documentNumber });
    // One address failing on a code locks it for that address only.
    const code = 'VTP-QQ7XK2';
    const noisy = ipOf();
    for (let n = 0; n < 10; n += 1) await lookup(code, `V2000000${n}`, noisy).expect(404);
    await lookup(code, 'V12345678', noisy).expect(429);
    await lookup(code, 'V12345678', ipOf()).expect(404);
    // Many addresses guessing the same code are stopped as a whole.
    const guessed = 'VTP-QQ7XK3';
    for (let n = 0; n < 40; n += 1)
      await lookup(guessed, `V3000000${n % 10}${n}`, ipOf()).expect(404);
    await lookup(guessed, 'V12345678', ipOf()).expect(429);
    // One address trying many codes is stopped, whatever the code.
    const scanner = ipOf();
    for (let n = 0; n < 30; n += 1) {
      await lookup(`VTP-SC${1000 + n}`, 'V12345678', scanner).expect(404);
    }
    await lookup('VTP-QQ7XK4', 'V12345678', scanner).expect(429);
  });
});
