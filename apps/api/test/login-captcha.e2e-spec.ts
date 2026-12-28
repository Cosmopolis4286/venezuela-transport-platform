import { randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request from 'supertest';

const expectDatabase = process.env.E2E_EXPECT_DATABASE === 'true';
const PASSWORD = 'una-clave-larga-y-segura';

describe.runIf(expectDatabase)('Sign-in captcha after wrong passwords (e2e, ADR-354)', () => {
  let app: NestExpressApplication;
  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    process.env.AUTH_RATE_LIMIT_MAX = '1000';
    process.env.LOGIN_CAPTCHA_AFTER_FAILURES = '2';
    const { AppModule } = await import('../src/app.module.js');
    const { configureApp } = await import('../src/app.setup.js');
    const { CaptchaService } = await import('../src/modules/identity/captcha.service.js');
    // Stands in for Cloudflare: only the token «humano» passes.
    const fake = { enabled: true, verify: async (token?: string) => token === 'humano' };
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(CaptchaService)
      .useValue(fake)
      .compile();
    app = moduleRef.createNestApplication<NestExpressApplication>();
    configureApp(app);
    await app.init();
  });

  afterAll(async () => {
    await app?.close();
  });

  it('asks for the captcha only after the wrong passwords pile up, without counting that ask', async () => {
    const email = `captcha-${randomUUID()}@example.com`;
    await http()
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
    const login = (password: string, captchaToken?: string) =>
      http().post('/api/v1/auth/login').send({ email, password, client: 'web', captchaToken });

    // The first two wrong passwords are just wrong passwords.
    await login('mala-clave-uno').expect(401);
    await login('mala-clave-dos').expect(401);

    // From now on a person has to be proven, even with the right password.
    const asked = await login(PASSWORD).expect(403);
    expect(asked.body.error.reason).toBe('CAPTCHA_REQUIRED');
    expect((await login(PASSWORD, 'robot').expect(403)).body.error.reason).toBe('CAPTCHA_REQUIRED');

    // With the answer, a wrong password is still wrong (and counts) and the right one gets in.
    await login('mala-clave-tres', 'humano').expect(401);
    await login(PASSWORD, 'humano').expect(200);
  });

  it('does not ask a person who has not failed', async () => {
    const email = `captcha-${randomUUID()}@example.com`;
    await http()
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
    await http()
      .post('/api/v1/auth/login')
      .send({ email, password: PASSWORD, client: 'web' })
      .expect(200);
  });
});
