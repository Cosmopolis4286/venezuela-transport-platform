import { randomInt, randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import type {
  AdminAdvances,
  AuthResponse,
  IndependentLine,
  MyAdvances,
  Organization,
  OrganizationMembershipSummary,
  PlatformRole,
  ReplaceDriverLevelsRequest,
} from '@vtp/shared-types';
import { eq } from 'drizzle-orm';
import request from 'supertest';
import { DatabaseService } from '../src/database/database.service.js';
import { advanceDeductionFor } from '../src/modules/advances/advance-repayment.js';
import { users } from '../src/modules/identity/identity.schema.js';
import { memberships } from '../src/modules/organizations/organizations.schema.js';
import { driverPayoutAccounts } from '../src/modules/settlements/settlements.schema.js';

const expectDatabase = process.env.E2E_EXPECT_DATABASE === 'true';
const uniqueRif = () => `J-${randomInt(10_000_000, 99_999_999)}-${randomInt(0, 9)}`;

/** Advances with a discount for independent drivers (ADR-311). */
describe.runIf(expectDatabase)('Driver advances (e2e)', () => {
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

  const person = async (platformRole?: PlatformRole) => {
    const res = (
      await http()
        .post('/api/v1/auth/register')
        .send({
          email: `advances-${randomUUID()}@example.com`,
          password: 'una frase larga de prueba',
          firstName: 'Persona',
          lastName: 'Adelantos',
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

  it(
    'a driver on a financing level asks, finance approves and transfers, and it is repaid',
    { timeout: 60_000 },
    async () => {
      const db = app.get(DatabaseService).db;
      const [admin, support, driver, outsider] = [
        await person('admin'),
        await person('support'),
        await person(),
        await person(),
      ];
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
                legalName: `VTP Adelantos ${run}`,
                tradeName: 'VTP',
                rif: uniqueRif(),
              })
              .expect(201)
          ).body as OrganizationMembershipSummary
        ).organization;
      }
      await db
        .insert(memberships)
        .values({ organizationId: line.id, userId: driver.user.id, role: 'driver' });

      const settings = (financingEnabled: boolean) => ({
        punctualPayments: true,
        paymentGraceDays: 2,
        documentsUpToDate: false,
        advanceWeeklyPercent: 50,
        financingEnabled,
      });
      const ladder: ReplaceDriverLevelsRequest['levels'] = [
        {
          name: 'Base',
          minTrips: 0,
          minMonths: 0,
          minRating: null,
          minRatedTrips: 0,
          benefits: null,
          commissionDiscount: '0.00',
          financing: true,
          advanceLimit: '100.00',
        },
      ];
      const save = (financingEnabled: boolean, body = ladder) =>
        http()
          .put('/api/v1/admin/driver-levels')
          .set('Authorization', admin.auth)
          .send({ settings: settings(financingEnabled), levels: body });
      const mine = (who = driver) =>
        http().get('/api/v1/me/advances').set('Authorization', who.auth);
      const adminList = async () =>
        (await http().get('/api/v1/admin/advances').set('Authorization', admin.auth).expect(200))
          .body as AdminAdvances;

      // --- Financing off: nothing exists. An advance limit above the ceiling is refused.
      await save(false).expect(200);
      await mine().expect(404);
      await save(true, [{ ...ladder[0]!, advanceLimit: '99999.00' }]).expect(400);
      await save(true).expect(200);

      // --- Only independents see it; a driver with no payout account cannot ask yet.
      await mine(outsider).expect(404);
      expect((await mine().expect(200)).body).toMatchObject({
        limit: '100.00',
        blocked: 'no_payout_account',
        weeklyPercent: 50,
      });
      await http()
        .post('/api/v1/me/advances')
        .set('Authorization', driver.auth)
        .send({ amount: '50.00' })
        .expect(409);
      await db.insert(driverPayoutAccounts).values({
        userId: driver.user.id,
        method: 'pago_movil',
        bank: '0102',
        account: '04141234567',
        holderId: 'V-12345678',
        holderName: 'Persona Adelantos',
      });
      expect(((await mine().expect(200)).body as MyAdvances).blocked).toBeNull();

      // --- Asking: above the limit is refused; one open advance at a time.
      const over = await http()
        .post('/api/v1/me/advances')
        .set('Authorization', driver.auth)
        .send({ amount: '150.00' })
        .expect(409);
      expect(over.body.error.reason).toBe('ADVANCE_OVER_LIMIT');
      const asked = (
        await http()
          .post('/api/v1/me/advances')
          .set('Authorization', driver.auth)
          .send({ amount: '80.00', note: 'Repuesto de la moto' })
          .expect(201)
      ).body as MyAdvances;
      expect(asked.open).toMatchObject({
        status: 'requested',
        amount: '80.00',
        outstanding: '80.00',
      });
      expect(asked.blocked).toBe('open_advance');
      const again = await http()
        .post('/api/v1/me/advances')
        .set('Authorization', driver.auth)
        .send({ amount: '10.00' })
        .expect(409);
      expect(again.body.error.reason).toBe('ADVANCE_ALREADY_OPEN');
      const id = asked.open!.id;

      // --- Finance only: support cannot see or decide; it must be approved before it is sent.
      await http().get('/api/v1/admin/advances').set('Authorization', support.auth).expect(403);
      await http()
        .post(`/api/v1/admin/advances/${id}/sent`)
        .set('Authorization', admin.auth)
        .send({ method: 'pago_movil', reference: `AD${run}` })
        .expect(409);
      expect((await adminList()).requested.map((a) => a.id)).toContain(id);
      await http()
        .post(`/api/v1/admin/advances/${id}/approve`)
        .set('Authorization', admin.auth)
        .expect(204);
      await http()
        .post(`/api/v1/admin/advances/${id}/approve`)
        .set('Authorization', admin.auth)
        .expect(409);
      expect((await adminList()).approved.find((x) => x.id === id)).toMatchObject({
        account: { method: 'pago_movil', account: '04141234567' },
      });
      // Nothing is owed until the money is transferred.
      await http()
        .post(`/api/v1/me/advances/${id}/payments`)
        .set('Authorization', driver.auth)
        .send({ amount: '10.00', method: 'usdt', reference: `X${run}` })
        .expect(409);
      await http()
        .post(`/api/v1/admin/advances/${id}/sent`)
        .set('Authorization', admin.auth)
        .send({ method: 'pago_movil', reference: `AD${run}` })
        .expect(204);
      const sent = (await adminList()).outstanding.find((a) => a.id === id);
      expect(sent).toMatchObject({ status: 'sent', outstanding: '80.00' });

      // --- Weekly payout: half of a 40.00 payout is kept, never more than what is owed.
      await db.transaction(async (tx) => {
        expect(await advanceDeductionFor(tx, driver.user.id, line!.id, '40.00', 50)).toMatchObject({
          advanceId: id,
          deduction: '20.00',
        });
        expect(await advanceDeductionFor(tx, driver.user.id, line!.id, '400.00', 50)).toMatchObject(
          {
            deduction: '80.00',
          },
        );
        expect(await advanceDeductionFor(tx, outsider.user.id, line!.id, '40.00', 50)).toBeNull();
      });

      // --- Paying by hand: a report, confirmed by finance, repays; too much is refused.
      const exceeds = await http()
        .post(`/api/v1/me/advances/${id}/payments`)
        .set('Authorization', driver.auth)
        .send({ amount: '90.00', method: 'usdt', reference: `P0${run}` })
        .expect(409);
      expect(exceeds.body.error.reason).toBe('ADVANCE_PAYMENT_EXCEEDS');
      const reported = (
        await http()
          .post(`/api/v1/me/advances/${id}/payments`)
          .set('Authorization', driver.auth)
          .send({ amount: '30.00', method: 'usdt', reference: `P1${run}` })
          .expect(201)
      ).body as MyAdvances;
      expect(reported.open?.report).toMatchObject({ status: 'reported', amount: '30.00' });
      // The same operation number cannot be reported twice.
      await http()
        .post(`/api/v1/me/advances/${id}/payments`)
        .set('Authorization', driver.auth)
        .send({ amount: '5.00', method: 'usdt', reference: `P1${run}` })
        .expect(409);
      const reportId = reported.open!.report!.id;
      await http()
        .post(`/api/v1/admin/advances/${id}/payments/${reportId}/reject`)
        .set('Authorization', admin.auth)
        .send({ reason: 'No llegó' })
        .expect(204);
      expect(((await mine().expect(200)).body as MyAdvances).open).toMatchObject({
        outstanding: '80.00',
        report: { status: 'rejected', rejectionReason: 'No llegó' },
      });
      const second = (
        await http()
          .post(`/api/v1/me/advances/${id}/payments`)
          .set('Authorization', driver.auth)
          .send({ amount: '30.00', method: 'usdt', reference: `P2${run}` })
          .expect(201)
      ).body as MyAdvances;
      await http()
        .post(`/api/v1/admin/advances/${id}/payments/${second.open!.report!.id}/confirm`)
        .set('Authorization', admin.auth)
        .expect(204);
      expect(((await mine().expect(200)).body as MyAdvances).open).toMatchObject({
        status: 'sent',
        repaid: '30.00',
        outstanding: '50.00',
      });
      const last = (
        await http()
          .post(`/api/v1/me/advances/${id}/payments`)
          .set('Authorization', driver.auth)
          .send({ amount: '50.00', method: 'usdt', reference: `P3${run}` })
          .expect(201)
      ).body as MyAdvances;
      await http()
        .post(`/api/v1/admin/advances/${id}/payments/${last.open!.report!.id}/confirm`)
        .set('Authorization', admin.auth)
        .expect(204);

      // --- Repaid: it moves to the history and the driver can ask again.
      const done = (await mine().expect(200)).body as MyAdvances;
      expect(done.open).toBeNull();
      expect(done.history[0]).toMatchObject({ status: 'repaid', repaid: '80.00' });
      expect(done.blocked).toBeNull();

      // --- A request can be rejected, and cancelled while nobody transferred it.
      const next = (
        await http()
          .post('/api/v1/me/advances')
          .set('Authorization', driver.auth)
          .send({ amount: '20.00' })
          .expect(201)
      ).body as MyAdvances;
      await http()
        .post(`/api/v1/admin/advances/${next.open!.id}/reject`)
        .set('Authorization', admin.auth)
        .send({ reason: 'Primero devuelve lo anterior' })
        .expect(204);
      const rejected = (await mine().expect(200)).body as MyAdvances;
      expect(rejected.history[0]).toMatchObject({
        status: 'rejected',
        rejectionReason: 'Primero devuelve lo anterior',
      });
      const third = (
        await http()
          .post('/api/v1/me/advances')
          .set('Authorization', driver.auth)
          .send({ amount: '20.00' })
          .expect(201)
      ).body as MyAdvances;
      await http()
        .delete(`/api/v1/me/advances/${third.open!.id}`)
        .set('Authorization', driver.auth)
        .expect(200);
      expect(((await mine().expect(200)).body as MyAdvances).open).toBeNull();
      await save(false).expect(200);
    },
  );
});
