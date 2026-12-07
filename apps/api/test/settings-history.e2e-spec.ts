import { randomInt, randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import type {
  AuthResponse,
  PlatformRole,
  SettingChange,
  SettlementPolicy,
} from '@vtp/shared-types';
import { eq } from 'drizzle-orm';
import request from 'supertest';
import { DatabaseService } from '../src/database/database.service.js';
import { users } from '../src/modules/identity/identity.schema.js';

const expectDatabase = process.env.E2E_EXPECT_DATABASE === 'true';

/** Commission and refund changes leave a history line each (ADR-065). */
describe.runIf(expectDatabase)('Settings history (e2e)', () => {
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

  const person = async (platformRole?: PlatformRole) => {
    const res = (
      await http()
        .post('/api/v1/auth/register')
        .send({
          email: `history-${randomUUID()}@example.com`,
          password: 'una frase larga de prueba',
          firstName: 'Persona',
          lastName: 'Prueba',
          client: 'transport',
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
    return { auth: `Bearer ${res.tokens.accessToken}`, user: res.user };
  };

  it('records who changed what, from what, and why', async () => {
    const admin = await person('admin');
    const owner = await person();
    const {
      body: { organization },
    } = await http()
      .post('/api/v1/organizations')
      .set('Authorization', owner.auth)
      .send({
        type: 'bus_company',
        legalName: `Historial ${randomUUID().slice(0, 8)}`,
        rif: `J-${randomInt(10_000_000, 99_999_999)}-${randomInt(0, 9)}`,
      })
      .expect(201)
      .then((r) => r as { body: { organization: { id: string } } });
    await http()
      .post(`/api/v1/admin/organizations/${organization.id}/review`)
      .set('Authorization', admin.auth)
      .send({ decision: 'approve' })
      .expect(200);
    const policy = `/api/v1/admin/organizations/${organization.id}/policy`;
    const history = (query = '') =>
      http()
        .get(`/api/v1/admin/settings-history?organizationId=${organization.id}${query}`)
        .set('Authorization', admin.auth);

    // An operator's first commission: from nothing to 7.50, with a reason.
    await http()
      .put(policy)
      .set('Authorization', admin.auth)
      .send({ commissionRate: '7.50', refundTiers: null, reason: 'Acuerdo de lanzamiento' })
      .expect(200);
    let lines = (await history().expect(200)).body as SettingChange[];
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({
      scope: 'organization',
      key: 'commission_rate',
      from: null,
      to: '7.50',
      reason: 'Acuerdo de lanzamiento',
    });
    expect(lines[0]!.changedBy?.name).toContain('Persona');
    expect(lines[0]!.organization?.id).toBe(organization.id);

    // Saving the same values again writes nothing.
    await http()
      .put(policy)
      .set('Authorization', admin.auth)
      .send({ commissionRate: '7.50', refundTiers: null })
      .expect(200);
    expect(((await history().expect(200)).body as SettingChange[]).length).toBe(1);

    // A change records from and to; removing the override goes back to null.
    await http()
      .put(policy)
      .set('Authorization', admin.auth)
      .send({ commissionRate: '9.00', refundTiers: null, acceptsTripPacks: true })
      .expect(200);
    await http()
      .put(policy)
      .set('Authorization', admin.auth)
      .send({ commissionRate: null, refundTiers: null })
      .expect(200);
    lines = (await history().expect(200)).body as SettingChange[];
    const commission = lines.filter((l) => l.key === 'commission_rate').map((l) => [l.from, l.to]);
    expect(commission).toEqual([
      ['9.00', null],
      ['7.50', '9.00'],
      [null, '7.50'],
    ]);
    expect(lines.find((l) => l.key === 'accepts_trip_packs')).toMatchObject({
      from: false,
      to: true,
    });

    // Filters and paging.
    const onlyCommission = (await history('&key=commission_rate').expect(200))
      .body as SettingChange[];
    expect(onlyCommission.every((l) => l.key === 'commission_rate')).toBe(true);
    const page = (await history('&limit=2').expect(200)).body as SettingChange[];
    expect(page).toHaveLength(2);
    const next = (
      await history(`&limit=2&before=${encodeURIComponent(page.at(-1)!.createdAt)}`).expect(200)
    ).body as SettingChange[];
    expect(next.map((l) => l.id)).not.toContain(page[0]!.id);
    await history('&key=nope').expect(400);
    await history('&limit=0').expect(400);

    // Only finance sees it.
    await http().get('/api/v1/admin/settings-history').set('Authorization', owner.auth).expect(403);

    // The platform defaults: a change shows up under scope=platform, and is restored afterwards.
    const current = (
      await http()
        .get('/api/v1/admin/settlement-policy')
        .set('Authorization', admin.auth)
        .expect(200)
    ).body as SettlementPolicy;
    try {
      await http()
        .put('/api/v1/admin/settlement-policy')
        .set('Authorization', admin.auth)
        .send({ ...current, commissionRate: '11.00', reason: 'Prueba' })
        .expect(200);
      const platform = (
        await http()
          .get('/api/v1/admin/settings-history?scope=platform&key=commission_rate&limit=1')
          .set('Authorization', admin.auth)
          .expect(200)
      ).body as SettingChange[];
      expect(platform[0]).toMatchObject({
        scope: 'platform',
        from: current.commissionRate,
        to: '11.00',
      });
    } finally {
      await http()
        .put('/api/v1/admin/settlement-policy')
        .set('Authorization', admin.auth)
        .send(current);
    }
  });
});
