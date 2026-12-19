import { randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import type {
  AuthResponse,
  PlatformPermission,
  PlatformRole,
  PlatformRoleSetting,
  UserProfile,
} from '@vtp/shared-types';
import { eq } from 'drizzle-orm';
import request from 'supertest';
import { DatabaseService } from '../src/database/database.service.js';
import { auditEvents } from '../src/modules/audit/audit.schema.js';
import { users } from '../src/modules/identity/identity.schema.js';

const expectDatabase = process.env.E2E_EXPECT_DATABASE === 'true';
const PASSWORD = 'una frase larga de prueba';

/** Admins edit what each platform role may do (ADR-154). */
describe.runIf(expectDatabase)('Editable role permissions (e2e)', () => {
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

  const person = async (label: string, platformRole: PlatformRole) => {
    const res = (
      await http()
        .post('/api/v1/auth/register')
        .send({
          email: `roles-${label}-${run}@example.com`,
          password: PASSWORD,
          firstName: 'Persona',
          lastName: label,
          client: 'web',
          acceptTerms: true,
        })
        .expect(201)
    ).body as AuthResponse;
    await app
      .get(DatabaseService)
      .db.update(users)
      .set({ platformRole })
      .where(eq(users.id, res.user.id));
    return { auth: `Bearer ${res.tokens.accessToken}`, user: res.user };
  };

  it('edits a role at once, keeps admins whole and leaves a trail', async () => {
    const admin = await person('admin', 'admin');
    const reviewer = await person('reviewer', 'reviewer');
    const put = (auth: string, role: string, permissions: PlatformPermission[]) =>
      http()
        .put(`/api/v1/admin/platform-roles/${role}`)
        .set('Authorization', auth)
        .send({ permissions });
    const metrics = (auth: string) =>
      http().get('/api/v1/admin/metrics').set('Authorization', auth);
    const defaults = (
      await http().get('/api/v1/admin/platform-roles').set('Authorization', admin.auth).expect(200)
    ).body as PlatformRoleSetting[];
    const reviewerDefaults = defaults.find((r) => r.role === 'reviewer')!.defaults;
    expect(defaults.find((r) => r.role === 'admin')?.locked).toBe(true);

    // Only admins; never the admin role or the admin-only permission.
    await http()
      .get('/api/v1/admin/platform-roles')
      .set('Authorization', reviewer.auth)
      .expect(403);
    await put(reviewer.auth, 'support', []).expect(403);
    const locked = await put(admin.auth, 'admin', []).expect(409);
    expect(locked.body.error?.reason).toBe('PLATFORM_ROLE_LOCKED');
    await put(admin.auth, 'reviewer', ['staff.manage']).expect(400);
    await put(admin.auth, 'reviewer', ['nope' as PlatformPermission]).expect(400);
    await put(admin.auth, 'owner', []).expect(400);

    try {
      // A reviewer cannot read the metrics; once granted, it can, and its profile says so.
      await metrics(reviewer.auth).expect(403);
      const saved = (
        await put(admin.auth, 'reviewer', [...reviewerDefaults, 'metrics.view']).expect(200)
      ).body as PlatformRoleSetting[];
      expect(saved.find((r) => r.role === 'reviewer')?.permissions).toContain('metrics.view');
      await metrics(reviewer.auth).expect(200);
      const profile = (
        await http().get('/api/v1/me').set('Authorization', reviewer.auth).expect(200)
      ).body as UserProfile;
      expect(profile.platformPermissions).toContain('metrics.view');
      // And taking one away works the same way.
      await put(
        admin.auth,
        'reviewer',
        reviewerDefaults.filter((p) => p !== 'bookings.search'),
      ).expect(200);
      await metrics(reviewer.auth).expect(403);
      const after = (await http().get('/api/v1/me').set('Authorization', reviewer.auth).expect(200))
        .body as UserProfile;
      expect(after.platformPermissions).not.toContain('bookings.search');
    } finally {
      await put(admin.auth, 'reviewer', reviewerDefaults).expect(200);
    }
    await metrics(reviewer.auth).expect(403);
    const events = await app
      .get(DatabaseService)
      .db.select({ metadata: auditEvents.metadata })
      .from(auditEvents)
      .where(eq(auditEvents.actorUserId, admin.user.id));
    expect(events.length).toBeGreaterThanOrEqual(3);
  });
});
