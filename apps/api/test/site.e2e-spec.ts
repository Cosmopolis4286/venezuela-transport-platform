import { randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import type { AuthResponse, OtpChallengeResponse, SiteBrand, SiteConfig } from '@vtp/shared-types';
import { eq } from 'drizzle-orm';
import request from 'supertest';
import { DatabaseService } from '../src/database/database.service.js';
import { users } from '../src/modules/identity/identity.schema.js';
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

describe.runIf(expectDatabase)('Site content and catalog (e2e)', () => {
  let app: NestExpressApplication;
  const otp = new CapturingOtpSender();
  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    process.env.AUTH_RATE_LIMIT_MAX = '1000';
    process.env.RATE_LIMIT_MAX = '10000';
    process.env.OTP_RESEND_SECONDS = '0';
    process.env.OTP_MAX_PER_HOUR = '100';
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

  const signIn = async (role?: 'admin' | 'finance' | 'reviewer') => {
    const email = `site-e2e-${randomUUID()}@example.com`;
    const challenge = (
      await http()
        .post('/api/v1/auth/otp/request')
        .send({ channel: 'email', destination: email })
        .expect(202)
    ).body as OtpChallengeResponse;
    const res = (
      await http()
        .post('/api/v1/auth/otp/verify')
        .send({ challengeId: challenge.challengeId, code: otp.codeFor(email), client: 'web' })
        .expect(200)
    ).body as AuthResponse;
    if (role) {
      await app
        .get(DatabaseService)
        .db.update(users)
        .set({ platformRole: role })
        .where(eq(users.id, res.user.id));
    }
    return `Bearer ${res.tokens.accessToken}`;
  };

  it('serves the public catalog and the default site without an account', async () => {
    for (const path of ['routes', 'destinations', 'companies', 'terminals']) {
      const res = await http().get(`/api/v1/catalog/${path}`).expect(200);
      expect(Array.isArray(res.body)).toBe(true);
    }
    const site = (await http().get('/api/v1/site').expect(200)).body as SiteConfig;
    expect(site.menu.map((item) => item.key)).toContain('routes');
    expect(site.modules.map((item) => item.key)).toEqual(
      expect.arrayContaining(['hero', 'trust', 'how', 'benefits', 'cta']),
    );
  });

  it('lets only an administrator edit the landing, and checks what is sent', async () => {
    const current = (await http().get('/api/v1/site').expect(200)).body as SiteConfig;
    const body = { menu: current.menu, modules: current.modules };
    await http().put('/api/v1/admin/site').send(body).expect(401);
    for (const role of [undefined, 'finance', 'reviewer'] as const) {
      const auth = await signIn(role);
      await http().get('/api/v1/admin/site').set('Authorization', auth).expect(403);
      await http().put('/api/v1/admin/site').set('Authorization', auth).send(body).expect(403);
    }
    const admin = await signIn('admin');
    const put = (payload: unknown) =>
      http()
        .put('/api/v1/admin/site')
        .set('Authorization', admin)
        .send(payload as object);

    await put({ ...body, menu: [{ key: 'nope', enabled: true, labels: {} }] }).expect(400);
    await put({ ...body, modules: [{ key: 'nope', enabled: true, content: {} }] }).expect(400);
    await put({ ...body, menu: [body.menu[0], body.menu[0]] }).expect(400);
    await put({ ...body, menu: body.menu.map((item) => ({ ...item, enabled: false })) }).expect(
      400,
    );

    // Reorders, hides, renames and rewrites one text; unknown fields and empty texts are dropped.
    const reordered = [...body.modules].reverse().map((item) =>
      item.key === 'cta'
        ? { ...item, enabled: false }
        : item.key === 'hero'
          ? {
              ...item,
              content: {
                es: { heading: '  Viaja por Venezuela  ', intro: '', bogus: 'x' },
                en: { heading: 'Travel Venezuela' },
              },
            }
          : item,
    );
    const menu = body.menu.map((item) =>
      item.key === 'routes' ? { ...item, labels: { es: 'Líneas', en: 'Lines' } } : item,
    );
    const saved = (await put({ menu, modules: reordered }).expect(200)).body as SiteConfig;
    expect(saved.modules[0]?.key).toBe(reordered[0]?.key);
    const hero = saved.modules.find((item) => item.key === 'hero');
    expect(hero?.content).toEqual({
      es: { heading: 'Viaja por Venezuela' },
      en: { heading: 'Travel Venezuela' },
    });
    expect(saved.modules.find((item) => item.key === 'cta')?.enabled).toBe(false);
    const open = (await http().get('/api/v1/site').expect(200)).body as SiteConfig;
    expect(open.menu.find((item) => item.key === 'routes')?.labels.es).toBe('Líneas');

    // Restore the default look for other tests.
    await put({
      menu: body.menu.map((item) => ({ ...item, labels: {} })),
      modules: body.modules.map((item) => ({ ...item, content: {}, enabled: true })),
    }).expect(200);
  });
  it('lets the administrator rename the platform and upload its logo (ADR-119)', async () => {
    const first = (await http().get('/api/v1/site').expect(200)).body as SiteConfig;
    expect(first.brand.name).toBeTruthy();
    await http()
      .get('/api/v1/site/brand/logo')
      .expect(first.brand.logoPath ? 200 : 404);

    await http().put('/api/v1/admin/site/brand').send({ name: 'X', tagline: '' }).expect(401);
    const nobody = await signIn();
    await http()
      .put('/api/v1/admin/site/brand')
      .set('Authorization', nobody)
      .send({ name: 'X', tagline: '' })
      .expect(403);

    const admin = await signIn('admin');
    const put = (payload: unknown) =>
      http()
        .put('/api/v1/admin/site/brand')
        .set('Authorization', admin)
        .send(payload as object);
    await put({ name: '   ', tagline: '' }).expect(400);
    await put({ name: 'x'.repeat(41), tagline: '' }).expect(400);
    const saved = (
      await put({ name: '  Orivana  ', tagline: 'Cada destino, más cerca.' }).expect(200)
    ).body as SiteBrand;
    expect(saved.name).toBe('Orivana');

    const png = Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      Buffer.alloc(32),
    ]);
    const upload = (content: Buffer, name: string) =>
      http()
        .put('/api/v1/admin/site/brand/logo')
        .set('Authorization', admin)
        .attach('file', content, name);
    // By content: a text file renamed to .png, and an SVG, are refused.
    await upload(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>'), 'logo.png').expect(
      400,
    );
    const withLogo = (await upload(png, 'logo.png').expect(200)).body as SiteBrand;
    expect(withLogo.logoPath).toMatch(/^\/site\/brand\/logo\?v=\d+$/);
    const served = await http().get('/api/v1/site/brand/logo').expect(200);
    expect(served.headers['content-type']).toContain('image/png');
    expect(((await http().get('/api/v1/site').expect(200)).body as SiteConfig).brand.name).toBe(
      'Orivana',
    );

    const removed = (
      await http().delete('/api/v1/admin/site/brand/logo').set('Authorization', admin).expect(200)
    ).body as SiteBrand;
    expect(removed.logoPath).toBeNull();
    await http().get('/api/v1/site/brand/logo').expect(404);

    // Back to the built-in brand for other tests.
    await put({ name: first.brand.name, tagline: first.brand.tagline }).expect(200);
  });
});
