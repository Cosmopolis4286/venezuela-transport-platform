import { randomInt, randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import type { AuthResponse, PlatformRole } from '@vtp/shared-types';
import { eq } from 'drizzle-orm';
import request from 'supertest';
import { DatabaseService } from '../src/database/database.service.js';
import { users } from '../src/modules/identity/identity.schema.js';

const expectDatabase = process.env.E2E_EXPECT_DATABASE === 'true';

/** Periods, dates and filters of every list that has them: bad input is a 400, never a 500. */
describe.runIf(expectDatabase)('Periods and filters (e2e)', () => {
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
          email: `periods-${randomUUID()}@example.com`,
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

  it('answers 400 to impossible dates, bad months and reversed or huge ranges', async () => {
    const admin = await person('admin');
    const owner = await person();
    const { organization } = (
      await http()
        .post('/api/v1/organizations')
        .set('Authorization', owner.auth)
        .send({
          type: 'bus_company',
          legalName: `Periodos ${randomUUID().slice(0, 8)}`,
          rif: `J-${randomInt(10_000_000, 99_999_999)}-${randomInt(0, 9)}`,
        })
        .expect(201)
    ).body as { organization: { id: string } };
    await http()
      .post(`/api/v1/admin/organizations/${organization.id}/review`)
      .set('Authorization', admin.auth)
      .send({ decision: 'approve' })
      .expect(200);
    const org = `/api/v1/organizations/${organization.id}`;

    const get = (auth: string, path: string) => http().get(path).set('Authorization', auth);
    const o = owner.auth;
    const a = admin.auth;
    const impossible = '2026-13-45';
    const feb30 = '2026-02-30';
    const checks: [string, string, string][] = [
      // [who, path, what]
      [o, `${org}/trips?date=${impossible}`, 'trips: impossible date'],
      [o, `${org}/trips?date=${feb30}`, 'trips: Feb 30'],
      [o, `${org}/dispatch?date=${impossible}`, 'dispatch: impossible date'],
      [o, `${org}/tickets/boarding-issues?date=${impossible}`, 'boarding issues: impossible date'],
      [o, `${org}/cash-sales/mine?date=${impossible}`, 'cash sales: impossible date'],
      [o, `${org}/reports/sales?from=${impossible}`, 'sales report: impossible from'],
      [o, `${org}/reports/sales?from=2026-12-31&to=2026-01-01`, 'sales report: reversed'],
      [o, `${org}/reports/sales?from=2000-01-01&to=2026-12-31`, 'sales report: too long'],
      [o, `${org}/reports/occupancy?from=2026-12-31&to=2026-01-01`, 'occupancy: reversed'],
      [a, `/api/v1/admin/metrics?from=2026-12-31&to=2026-01-01`, 'metrics: reversed'],
      [a, `/api/v1/admin/metrics?from=2000-01-01&to=2026-12-31`, 'metrics: too long'],
      [o, `${org}/settlement/entries?month=2026-13`, 'settlement entries: month 13'],
      [a, `/api/v1/admin/fiscal/invoices?month=2026-00`, 'invoices: month 00'],
      [a, `/api/v1/admin/fiscal/books/sales?month=2026-13`, 'sales book: month 13'],
      [a, `/api/v1/admin/fiscal/books/purchases?month=abcd-ef`, 'purchases book: garbage month'],
      [o, `/api/v1/me/bookings?before=ayer`, 'my bookings: bad cursor'],
      [o, `/api/v1/me/bookings?limit=0`, 'my bookings: limit 0'],
      [o, `${org}/payouts?before=ayer`, 'payouts: bad cursor'],
      [o, `/api/v1/me/trip-packs?limit=0`, 'trip packs: limit 0'],
      [o, `/api/v1/me/taxi-rides?limit=1000`, 'my rides: limit too big'],
      [
        o,
        `/api/v1/search/departures?fromStopId=${randomUUID()}&toStopId=${randomUUID()}&date=${impossible}`,
        'search: impossible date',
      ],
    ];
    const failures: string[] = [];
    for (const [auth, path, what] of checks) {
      const res = await get(auth, path);
      if (res.status !== 400) failures.push(`${what} → ${res.status}`);
    }
    expect(failures).toEqual([]);

    // A valid cursor and page size are accepted (the lists are empty for a new user).
    const before = encodeURIComponent(new Date().toISOString());
    for (const path of ['me/bookings', 'me/taxi-rides', 'me/trip-packs']) {
      await get(o, `/api/v1/${path}?limit=5&before=${before}`).expect(200);
    }
    await get(o, `${org}/payouts?limit=5&before=${before}`).expect(200);
  });
});
