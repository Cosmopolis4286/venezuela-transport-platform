import { randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import {
  todayInVenezuela,
  type AuthResponse,
  type BrlRate,
  type BrlSyncResult,
} from '@vtp/shared-types';
import { eq, inArray } from 'drizzle-orm';
import request from 'supertest';
import { DatabaseService } from '../src/database/database.service.js';
import { brlRates } from '../src/modules/brl-rates/brl-rates.schema.js';
import { BrlRatesService } from '../src/modules/brl-rates/brl-rates.service.js';
import type { BrlRateFetcher, FetchedBrlRate } from '../src/modules/brl-rates/brl-sources.js';
import { users } from '../src/modules/identity/identity.schema.js';

const expectDatabase = process.env.E2E_EXPECT_DATABASE === 'true';

/** A source whose next answer the test decides, without touching the network. */
class FakeFetcher implements BrlRateFetcher {
  next: FetchedBrlRate | Error = new Error('not set');
  constructor(readonly source: 'ptax' | 'frankfurter') {}
  async fetch(): Promise<FetchedBrlRate> {
    if (this.next instanceof Error) throw this.next;
    return this.next;
  }
}

const inDays = (days: number) =>
  new Date(Date.parse(`${todayInVenezuela()}T12:00:00Z`) + days * 86_400_000)
    .toISOString()
    .slice(0, 10);

/**
 * The official real rate, fetched by a job (ADR-227). The rows are dated in the future and read
 * with a shifted «now», so other e2e files that use the real rate of today never see them.
 */
describe.runIf(expectDatabase)('Official BRL rate (e2e)', () => {
  let app: NestExpressApplication;
  const ptax = new FakeFetcher('ptax');
  const frankfurter = new FakeFetcher('frankfurter');
  const http = () => request(app.getHttpServer());
  const days = [inDays(2), inDays(3)];

  beforeAll(async () => {
    process.env.AUTH_RATE_LIMIT_MAX = '1000';
    process.env.RATE_LIMIT_MAX = '10000';
    const { AppModule } = await import('../src/app.module.js');
    const { configureApp } = await import('../src/app.setup.js');
    const { BRL_RATE_FETCHERS } = await import('../src/modules/brl-rates/brl-sources.js');
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(BRL_RATE_FETCHERS)
      .useValue([ptax, frankfurter])
      .compile();
    app = moduleRef.createNestApplication<NestExpressApplication>();
    configureApp(app);
    await app.init();
  });

  afterAll(async () => {
    await app?.get(DatabaseService).db.delete(brlRates).where(inArray(brlRates.date, days));
    await app?.close();
  });

  it(
    'takes the rate from PTAX, or Frankfurter when it fails, and refuses odd ones',
    { timeout: 30_000 },
    async () => {
      const service = app.get(BrlRatesService);

      ptax.next = { date: days[0]!, unitsPerUsd: '5.450000' };
      let result = await service.sync();
      expect(result).toMatchObject({
        ok: true,
        errors: [],
        rate: { date: days[0], source: 'ptax', unitsPerUsd: '5.450000' },
      });

      // PTAX fails: Frankfurter answers, and the same day is overwritten.
      ptax.next = new Error('PTAX answered 503');
      frankfurter.next = { date: days[1]!, unitsPerUsd: '5.460000' };
      result = await service.sync();
      expect(result).toMatchObject({
        ok: true,
        rate: { date: days[1], source: 'frankfurter' },
        errors: ['ptax: PTAX answered 503'],
      });

      // Both fail, or answer a date too far ahead, or a rate far from the previous: nothing saved.
      frankfurter.next = new Error('timeout');
      expect(await service.sync()).toEqual({
        ok: false,
        rate: null,
        errors: ['ptax: PTAX answered 503', 'frankfurter: timeout'],
      });
      ptax.next = { date: inDays(10), unitsPerUsd: '5.450000' };
      frankfurter.next = { date: days[1]!, unitsPerUsd: '9.000000' };
      result = await service.sync();
      expect(result.ok).toBe(false);
      expect(result.errors[0]).toMatch(/too far ahead/);
      expect(result.errors[1]).toMatch(/% away from the previous 5.460000/);
      expect((await service.list(50)).map((r) => r.unitsPerUsd)).not.toContain('9.000000');

      // The rate in force: dated today or before and at most five days old. Read with a «now»
      // three days ahead, the rate of days[1] is in force; a month ahead, it is too old.
      const later = new Date(Date.now() + 3 * 86_400_000);
      expect(await service.current(later)).toMatchObject({
        date: days[1],
        unitsPerUsd: '5.460000',
      });
      expect(await service.current(new Date(Date.now() + 30 * 86_400_000))).toBeNull();

      // Public: nothing of today yet. Staff (finance.manage) list and fetch it now.
      expect(
        (
          (await http().get('/api/v1/exchange-rates/official-brl').expect(200)).body as {
            rate: BrlRate | null;
          }
        ).rate,
      ).toBeNull();
      await http().post('/api/v1/admin/fiscal/brl-rates/sync').expect(401);
      const admin = (
        await http()
          .post('/api/v1/auth/register')
          .send({
            email: `brl-admin-${randomUUID()}@example.test`,
            password: 'una frase larga de prueba',
            firstName: 'Admin',
            lastName: 'Prueba',
            client: 'web',
            acceptTerms: true,
          })
          .expect(201)
      ).body as AuthResponse;
      const auth = `Bearer ${admin.tokens.accessToken}`;
      await http()
        .post('/api/v1/admin/fiscal/brl-rates/sync')
        .set('Authorization', auth)
        .expect(403);
      await app
        .get(DatabaseService)
        .db.update(users)
        .set({ platformRole: 'admin' })
        .where(eq(users.id, admin.user.id));
      ptax.next = { date: days[1]!, unitsPerUsd: '5.470000' };
      const synced = (
        await http()
          .post('/api/v1/admin/fiscal/brl-rates/sync')
          .set('Authorization', auth)
          .expect(200)
      ).body as BrlSyncResult;
      expect(synced).toMatchObject({ ok: true, rate: { source: 'ptax', unitsPerUsd: '5.470000' } });
      const listed = (
        await http().get('/api/v1/admin/fiscal/brl-rates').set('Authorization', auth).expect(200)
      ).body as BrlRate[];
      expect(listed.map((r) => r.date)).toEqual(expect.arrayContaining(days));
    },
  );
});
