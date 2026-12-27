import { randomInt, randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import type {
  AdminDriverLevelRow,
  AuthResponse,
  DriverLevelsConfig,
  IndependentLine,
  MyDriverLevel,
  Organization,
  OrganizationMembershipSummary,
  PlatformRole,
  ReplaceDriverLevelsRequest,
} from '@vtp/shared-types';
import { eq } from 'drizzle-orm';
import request from 'supertest';
import { vi } from 'vitest';
import { DatabaseService } from '../src/database/database.service.js';
import { commissionForDriver } from '../src/modules/settlements/ledger.js';
import { platformSettings } from '../src/modules/settlements/settlements.schema.js';
import { driverLevelStatus } from '../src/modules/driver-levels/driver-levels.schema.js';
import { users } from '../src/modules/identity/identity.schema.js';
import { vehicles } from '../src/modules/fleet/fleet.schema.js';
import { stops } from '../src/modules/network/network.schema.js';
import { memberships } from '../src/modules/organizations/organizations.schema.js';
import { DebtPaymentsService } from '../src/modules/settlements/debt-payments.service.js';
import { driverDebtReports } from '../src/modules/settlements/settlements.schema.js';
import { taxiRides } from '../src/modules/taxi/taxi.schema.js';

const expectDatabase = process.env.E2E_EXPECT_DATABASE === 'true';
const uniqueRif = () => `J-${randomInt(10_000_000, 99_999_999)}-${randomInt(0, 9)}`;
const DAY = 86_400_000;

/** Levels of the independent drivers, configurable, with payment lateness and financing (ADR-075). */
describe.runIf(expectDatabase)('Driver levels (e2e)', () => {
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
    vi.restoreAllMocks();
    await app?.close();
  });

  const person = async (platformRole?: PlatformRole) => {
    const res = (
      await http()
        .post('/api/v1/auth/register')
        .send({
          email: `levels-${randomUUID()}@example.com`,
          password: 'una frase larga de prueba',
          firstName: 'Persona',
          lastName: 'Niveles',
          client: 'web',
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

  const level = (
    name: string,
    over: Partial<ReplaceDriverLevelsRequest['levels'][number]> = {},
  ) => ({
    name,
    minTrips: 0,
    minMonths: 0,
    minRating: null,
    minRatedTrips: 0,
    benefits: null,
    commissionDiscount: '0.00',
    ...over,
  });
  const ladder = (financing = false): ReplaceDriverLevelsRequest['levels'] => [
    level('Nuevo'),
    level('Plata', {
      minTrips: 10,
      minMonths: 1,
      minRating: 4.5,
      minRatedTrips: 5,
      benefits: 'Insignia de plata',
    }),
    level('Oro', {
      minTrips: 50,
      minMonths: 3,
      minRating: 4.8,
      minRatedTrips: 20,
      financing,
    }),
  ];

  it(
    'places independent drivers on a configurable ladder, holds late payers back and hides financing while off',
    { timeout: 40_000 },
    async () => {
      const db = app.get(DatabaseService).db;
      const [admin, driver, passenger, outsider] = [
        await person('admin'),
        await person(),
        await person(),
        await person(),
      ];

      // --- A line the platform runs, and a driver who has worked on it for ~3 months.
      const lines = (
        await http()
          .get('/api/v1/admin/independent-lines')
          .set('Authorization', admin.auth)
          .expect(200)
      ).body as IndependentLine[];
      let line: Organization | undefined = lines[0]?.organization;
      if (!line) {
        line = (
          (
            await http()
              .post('/api/v1/admin/independent-lines')
              .set('Authorization', admin.auth)
              .send({
                type: 'moto_line',
                legalName: `VTP Niveles ${run}`,
                tradeName: 'VTP',
                rif: uniqueRif(),
              })
              .expect(201)
          ).body as OrganizationMembershipSummary
        ).organization;
      }
      await db.insert(memberships).values({
        organizationId: line.id,
        userId: driver.user.id,
        role: 'driver',
        createdAt: new Date(Date.now() - 100 * DAY),
      });
      // 12 finished rides, all rated 5.
      const [terminal] = await db
        .insert(stops)
        .values({ kind: 'terminal', name: `Terminal niveles ${run}`, city: 'Caracas', state: 'DC' })
        .returning({ id: stops.id });
      const [bike] = await db
        .insert(vehicles)
        .values({
          organizationId: line.id,
          plate: `NV${randomInt(1000, 9999)}${run.slice(0, 2).toUpperCase()}`,
          mode: 'motorcycle',
          ownerUserId: driver.user.id,
        })
        .returning({ id: vehicles.id });
      await db.insert(taxiRides).values(
        Array.from({ length: 12 }, () => ({
          passengerUserId: passenger.user.id,
          kind: 'terminal' as const,
          terminalStopId: terminal!.id,
          direction: 'to_terminal' as const,
          vehicleId: bike!.id,
          fareAmount: '2.00',
          fareCurrency: 'USD' as const,
          mode: 'motorcycle' as const,
          address: 'Calle 1',
          passengers: 1,
          status: 'completed' as const,
          expiresAt: new Date(),
          organizationId: line!.id,
          driverUserId: driver.user.id,
          completedAt: new Date(),
          rating: 5,
          ratedAt: new Date(),
        })),
      );

      const mine = async (who = driver) =>
        (await http().get('/api/v1/me/driver-level').set('Authorization', who.auth).expect(200))
          .body as MyDriverLevel;
      const save = (body: ReplaceDriverLevelsRequest, auth = admin.auth) =>
        http().put('/api/v1/admin/driver-levels').set('Authorization', auth).send(body);
      const settings = (over: Partial<ReplaceDriverLevelsRequest['settings']> = {}) => ({
        punctualPayments: true,
        paymentGraceDays: 2,
        documentsUpToDate: true,
        advanceWeeklyPercent: 50,
        financingEnabled: false,
        ...over,
      });

      // --- Only drivers of the platform's line have a level; the ladder is global, so the test sets its own.
      await http().get('/api/v1/me/driver-level').set('Authorization', outsider.auth).expect(404);
      const before = await mine();
      expect(before.metrics).toMatchObject({
        trips: 12,
        months: 3,
        rating: { average: 5, count: 12 },
      });

      // --- Only platform admins set the ladder, and it must make sense.
      await save({ settings: settings(), levels: ladder() }, passenger.auth).expect(403);
      const bad = await save({
        settings: settings(),
        levels: [level('Nuevo', { minTrips: 5 }), ...ladder().slice(1)],
      }).expect(400);
      expect(bad.body.error.reason).toBe('DRIVER_LEVELS_INVALID');
      await save({
        settings: settings(),
        levels: [...ladder().slice(0, 2), level('Oro', { minTrips: 5 })],
      }).expect(400);
      await save({ settings: settings({ paymentGraceDays: 99 }), levels: ladder() }).expect(400);

      const saved = (await save({ settings: settings(), levels: ladder() }).expect(200))
        .body as DriverLevelsConfig;
      expect(saved.levels.map((l) => l.name)).toEqual(['Nuevo', 'Plata', 'Oro']);
      expect(saved.settings).toEqual(settings());
      // Financing is off: nothing about it is returned.
      expect(saved.levels.every((l) => !('financing' in l))).toBe(true);

      // --- Twelve trips, three months and a 5.0 average: Plata; Oro asks for more.
      const silver = await mine();
      expect(silver.level).toMatchObject({
        name: 'Plata',
        position: 1,
        benefits: 'Insignia de plata',
      });
      expect(silver.ladder).toEqual(['Nuevo', 'Plata', 'Oro']);
      expect(silver.next?.name).toBe('Oro');
      expect(silver.next?.progress).toEqual([
        { key: 'trips', current: 12, required: 50, met: false },
        { key: 'months', current: 3, required: 3, met: true },
        { key: 'rating', current: 5, required: 4.8, met: false },
      ]);
      expect('financing' in silver.level!).toBe(false);
      expect('financing' in silver.next!).toBe(false);

      // --- Late paying the platform: after the grace days the driver goes back to the lowest level.
      const debts = vi.spyOn(app.get(DebtPaymentsService), 'debts').mockResolvedValue([
        {
          organization: { id: line.id, name: 'VTP' },
          currency: 'USD',
          amount: '5.00',
          accounts: [],
          report: null,
        },
      ]);
      // First sight of the debt: the clock starts, the driver is still on time.
      expect((await mine()).level?.name).toBe('Plata');
      await db
        .update(driverLevelStatus)
        .set({ debtSince: new Date(Date.now() - 1 * DAY) })
        .where(eq(driverLevelStatus.userId, driver.user.id));
      expect((await mine()).level?.name).toBe('Plata');
      await db
        .update(driverLevelStatus)
        .set({ debtSince: new Date(Date.now() - 3 * DAY) })
        .where(eq(driverLevelStatus.userId, driver.user.id));
      const late = await mine();
      expect(late.level?.name).toBe('Nuevo');
      expect(late.metrics.lateOnPayments).toBe(true);
      // A longer grace gives the driver more time.
      await save({ settings: settings({ paymentGraceDays: 5 }), levels: saved.levels }).expect(200);
      expect((await mine()).level?.name).toBe('Plata');
      await save({ settings: settings(), levels: saved.levels }).expect(200);
      expect((await mine()).level?.name).toBe('Nuevo');
      // Reporting a payment counts as paying while finance checks it.
      await db.insert(driverDebtReports).values({
        userId: driver.user.id,
        organizationId: line.id,
        currency: 'USD',
        amount: '5.00',
        method: 'usdt',
        reference: `ref-${run}`,
        status: 'reported',
      });
      expect((await mine()).level?.name).toBe('Plata');
      await db.delete(driverDebtReports).where(eq(driverDebtReports.userId, driver.user.id));
      expect((await mine()).level?.name).toBe('Nuevo');
      // Punctual payments off: the debt does not matter for levels.
      await save({
        settings: settings({ punctualPayments: false }),
        levels: saved.levels,
      }).expect(200);
      expect((await mine()).level?.name).toBe('Plata');
      // Debt paid: the driver climbs back.
      debts.mockResolvedValue([]);
      await save({ settings: settings(), levels: saved.levels }).expect(200);
      expect((await mine()).level?.name).toBe('Plata');

      // --- Financing: off by default and invisible; the admin can switch it on and off.
      const withFinancing = (
        await save({
          settings: settings({ financingEnabled: true }),
          levels: ladder(true),
        }).expect(200)
      ).body as DriverLevelsConfig;
      expect(withFinancing.levels.map((l) => l.financing)).toEqual([false, false, true]);
      const on = await mine();
      expect(on.level?.financing).toBe(false);
      expect(on.next?.financing).toBe(true);
      const rowsOn = (
        await http()
          .get('/api/v1/admin/driver-levels/drivers')
          .set('Authorization', admin.auth)
          .expect(200)
      ).body as AdminDriverLevelRow[];
      expect(rowsOn.find((r) => r.userId === driver.user.id)).toMatchObject({
        level: 'Plata',
        financingEligible: false,
      });

      const off = (await save({ settings: settings(), levels: withFinancing.levels }).expect(200))
        .body as DriverLevelsConfig;
      expect(off.levels.every((l) => !('financing' in l))).toBe(true);
      const hidden = await mine();
      expect('financing' in hidden.level!).toBe(false);
      expect('financing' in hidden.next!).toBe(false);
      const rowsOff = (
        await http()
          .get('/api/v1/admin/driver-levels/drivers')
          .set('Authorization', admin.auth)
          .expect(200)
      ).body as AdminDriverLevelRow[];
      const row = rowsOff.find((r) => r.userId === driver.user.id)!;
      expect(row.level).toBe('Plata');
      expect('financingEligible' in row).toBe(false);
      // Switching it off kept the marks: switching it back on shows them again.
      const back = (
        await save({
          settings: settings({ financingEnabled: true }),
          levels: off.levels,
        }).expect(200)
      ).body as DriverLevelsConfig;
      expect(back.levels.map((l) => l.financing)).toEqual([false, false, false]);

      // --- ADR-308: discounts per level, history, projection and the commission on a ride.
      await save({
        settings: settings(),
        levels: [
          level('Nuevo', { commissionDiscount: '2.00' }),
          level('Plata', { minTrips: 10, minMonths: 1, minRating: 4.5, minRatedTrips: 5 }),
        ],
      }).expect(400); // the first level cannot give a discount
      await save({
        settings: settings(),
        levels: [
          level('Nuevo'),
          level('Plata', {
            minTrips: 10,
            minMonths: 1,
            minRating: 4.5,
            minRatedTrips: 5,
            commissionDiscount: '3.00',
          }),
          level('Oro', {
            minTrips: 50,
            minMonths: 3,
            minRating: 4.8,
            minRatedTrips: 20,
            commissionDiscount: '2.00',
          }),
        ],
      }).expect(400); // a higher level cannot give less
      const discounted = (
        await save({
          settings: settings(),
          levels: [
            level('Nuevo'),
            level('Plata', {
              minTrips: 10,
              minMonths: 1,
              minRating: 4.5,
              minRatedTrips: 5,
              commissionDiscount: '2.50',
            }),
            level('Oro', {
              minTrips: 50,
              minMonths: 3,
              minRating: 4.8,
              minRatedTrips: 20,
              commissionDiscount: '4.00',
            }),
          ],
        }).expect(200)
      ).body as DriverLevelsConfig;
      expect(discounted.levels.map((l) => l.commissionDiscount)).toEqual(['0.00', '2.50', '4.00']);
      const plata = await mine();
      expect(plata.level).toMatchObject({ name: 'Plata', commissionDiscount: '2.50' });
      expect(plata.next).toMatchObject({ name: 'Oro', commissionDiscount: '4.00' });
      expect(plata.held).toBeNull();
      // Ratings are met (5.0): the missing trips give an estimated day.
      expect(plata.projection?.estimatedOn).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(plata.history[0]).toMatchObject({ to: 'Plata' });
      // The independent commission is 10 %: this driver pays 7.5 %, a driver with no level pays 10 %.
      const [settingsBefore] = await db.select().from(platformSettings);
      await db.update(platformSettings).set({ independentCommissionRate: '10.00' });
      try {
        expect(await commissionForDriver(db, driver.user.id)).toBe('7.50');
        expect(await commissionForDriver(db, outsider.user.id)).toBe('10.00');
        expect(await commissionForDriver(db, null)).toBe('10.00');
      } finally {
        await db
          .update(platformSettings)
          .set({ independentCommissionRate: settingsBefore!.independentCommissionRate });
      }
      const listed = (
        await http()
          .get('/api/v1/admin/driver-levels/drivers')
          .set('Authorization', admin.auth)
          .expect(200)
      ).body as AdminDriverLevelRow[];
      expect(listed.find((r) => r.userId === driver.user.id)?.held).toBeNull();
    },
  );
});
