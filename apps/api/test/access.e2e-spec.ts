import { randomInt, randomUUID } from 'node:crypto';
import { ModulesContainer } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import type { AuthClient, AuthResponse } from '@vtp/shared-types';
import { eq } from 'drizzle-orm';
import request from 'supertest';
import { DatabaseService } from '../src/database/database.service.js';
import { users } from '../src/modules/identity/identity.schema.js';
import { OrganizationAccessGuard } from '../src/modules/organizations/organization-access.js';
import { PlatformPermissionGuard } from '../src/modules/identity/platform-role.guard.js';
import { IS_PUBLIC } from '../src/modules/identity/auth.decorators.js';
import { SIGNED_IN_ROUTES } from './support/signed-in-routes.js';

const expectDatabase = process.env.E2E_EXPECT_DATABASE === 'true';

describe.runIf(expectDatabase)('Access control (e2e)', () => {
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

  /** Every route and the access decision it declares. */
  const inventory = () => {
    const rows: { route: string; kind: 'public' | 'platform' | 'organization' | 'signed-in' }[] =
      [];
    const methods = ['get', 'post', 'put', 'delete', 'patch', 'all', 'options', 'head'];
    const wrappers = [...app.get(ModulesContainer).values()].flatMap((m) => [
      ...m.controllers.values(),
    ]);
    for (const wrapper of wrappers) {
      const instance = wrapper.instance as object | undefined;
      if (!instance) continue;
      const ctor = instance.constructor;
      const base = (Reflect.getMetadata('path', ctor) as string | undefined) ?? '';
      const classGuards = (Reflect.getMetadata('__guards__', ctor) as unknown[] | undefined) ?? [];
      const proto = Object.getPrototypeOf(instance) as Record<string, unknown>;
      for (const name of Object.getOwnPropertyNames(proto)) {
        const handler = proto[name];
        if (typeof handler !== 'function') continue;
        const verb = Reflect.getMetadata('method', handler) as number | undefined;
        if (verb === undefined) continue;
        const path = (Reflect.getMetadata('path', handler) as string | undefined) ?? '';
        const guards = [
          ...classGuards,
          ...((Reflect.getMetadata('__guards__', handler) as unknown[] | undefined) ?? []),
        ];
        const isPublic = (Reflect.getMetadata(IS_PUBLIC, handler) ??
          Reflect.getMetadata(IS_PUBLIC, ctor)) as boolean | undefined;
        const kind = isPublic
          ? 'public'
          : guards.includes(PlatformPermissionGuard)
            ? 'platform'
            : guards.includes(OrganizationAccessGuard)
              ? 'organization'
              : 'signed-in';
        rows.push({
          route: `${(methods[verb] ?? String(verb)).toUpperCase()} /${[base, path]
            .filter(Boolean)
            .join('/')}`.replace(/\/+/g, '/'),
          kind,
        });
      }
    }
    return rows;
  };

  it('every route is public, staff-only, organization-only, or on the reviewed signed-in list', () => {
    const signedIn = inventory()
      .filter((row) => row.kind === 'signed-in')
      .map((row) => `${row.route} ${row.kind}`)
      .sort();
    // A new route that checks nothing beyond "signed in" must be reviewed and added to
    // test/support/signed-in-routes.ts (it may only touch the caller's own data).
    expect(signedIn).toEqual([...SIGNED_IN_ROUTES].sort());
  });

  const signIn = async (label: string, client: AuthClient) => {
    const body = (
      await http()
        .post('/api/v1/auth/register')
        .send({
          email: `access-${label}-${client}-${run}@example.test`,
          password: 'una frase larga de prueba',
          firstName: label,
          lastName: 'Prueba',
          client,
          acceptTerms: true,
        })
        .expect(201)
    ).body as AuthResponse;
    return { ...body, auth: `Bearer ${body.tokens.accessToken}` };
  };

  it('keeps staff and operator routes to the apps that have those screens', async () => {
    const db = app.get(DatabaseService).db;
    const web = await signIn('personal', 'web');
    await db.update(users).set({ platformRole: 'admin' }).where(eq(users.id, web.user.id));

    // The same account, with a session made in each app.
    const login = async (client: AuthClient) =>
      `Bearer ${
        (
          (
            await http()
              .post('/api/v1/auth/login')
              .send({
                email: `access-personal-web-${run}@example.test`,
                password: 'una frase larga de prueba',
                client,
              })
              .expect(200)
          ).body as AuthResponse
        ).tokens.accessToken
      }`;
    const passenger = await login('passenger');
    const transport = await login('transport');

    // Platform staff routes: only the web panel.
    await http().get('/api/v1/admin/organizations').set('Authorization', web.auth).expect(200);
    await http().get('/api/v1/admin/organizations').set('Authorization', passenger).expect(403);
    await http().get('/api/v1/admin/organizations').set('Authorization', transport).expect(403);

    // Organization routes: web and transport, never the passenger app.
    const owner = await signIn('duena', 'web');
    const org = (
      await http()
        .post('/api/v1/organizations')
        .set('Authorization', owner.auth)
        .send({
          type: 'bus_company',
          legalName: `Transporte ${run} C.A.`,
          rif: `J-${randomInt(10_000_000, 99_999_999)}-${randomInt(0, 9)}`,
        })
        .expect(201)
    ).body as { organization: { id: string } };
    const ownerLogin = async (client: AuthClient) =>
      `Bearer ${
        (
          (
            await http()
              .post('/api/v1/auth/login')
              .send({
                email: `access-duena-web-${run}@example.test`,
                password: 'una frase larga de prueba',
                client,
              })
              .expect(200)
          ).body as AuthResponse
        ).tokens.accessToken
      }`;
    const url = `/api/v1/organizations/${org.organization.id}/members`;
    await http().get(url).set('Authorization', owner.auth).expect(200);
    const transportToken = await ownerLogin('transport');
    await http().get(url).set('Authorization', transportToken).expect(200);
    const passengerToken = await ownerLogin('passenger');
    await http().get(url).set('Authorization', passengerToken).expect(403);
  });
});
