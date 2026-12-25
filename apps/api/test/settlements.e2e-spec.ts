import { randomInt, randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import {
  todayInVenezuela,
  type AdminSettlementSummary,
  type AuthResponse,
  type Booking,
  type OrganizationMembershipSummary,
  type OrganizationSettlement,
  type OtpChallengeResponse,
  type Payment,
  type Payout,
  type ReconciliationReport,
  type RefundDuePayment,
  type Route,
  type PartnerEarnings,
  type SettlementEntry,
  type SettlementPolicy,
  type Stop,
} from '@vtp/shared-types';
import { eq, sql } from 'drizzle-orm';
import request from 'supertest';
import { DatabaseService } from '../src/database/database.service.js';
import { bookings } from '../src/modules/bookings/bookings.schema.js';
import { users } from '../src/modules/identity/identity.schema.js';
import { ReconciliationService } from '../src/modules/settlements/reconciliation.service.js';
import { payouts } from '../src/modules/settlements/settlements.schema.js';
import type { OtpMessage, OtpSender } from '../src/modules/identity/otp/otp-sender.js';
import { addDays } from '../src/modules/network/departures.js';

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

describe.runIf(expectDatabase)('Settlements and refunds (e2e)', () => {
  let app: NestExpressApplication;
  const otp = new CapturingOtpSender();
  const http = () => request(app.getHttpServer());
  const run = randomUUID().slice(0, 8);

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

  const signIn = async (email = `settle-e2e-${randomUUID()}@example.com`) => {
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
    return { auth: `Bearer ${res.tokens.accessToken}`, user: res.user, email };
  };

  it(
    'earns full fares with the service fee on top, records and voids payouts, and clears refunds',
    { timeout: 30_000 },
    async () => {
      const db = app.get(DatabaseService).db;
      const staff = async (role: 'admin' | 'reviewer') => {
        const user = await signIn();
        await db.update(users).set({ platformRole: role }).where(eq(users.id, user.user.id));
        return user;
      };
      const [admin, reviewer, admin2] = [
        await staff('admin'),
        await staff('reviewer'),
        await staff('admin'),
      ];

      // --- Setup: an approved bus company with a route priced in dollars.
      const stop = async (name: string) =>
        (
          await http()
            .post('/api/v1/admin/stops')
            .set('Authorization', reviewer.auth)
            .send({ kind: 'terminal', name: `${name} ${run}`, city: name, state: 'Estado' })
            .expect(201)
        ).body as Stop;
      const [valencia, merida] = [await stop('Valencia'), await stop('Mérida')];
      const owner = await signIn();
      const { organization } = (
        await http()
          .post('/api/v1/organizations')
          .set('Authorization', owner.auth)
          .send({
            type: 'bus_company',
            legalName: `Liquidaciones ${run}`,
            rif: `J-${randomInt(10_000_000, 99_999_999)}-${randomInt(0, 9)}`,
          })
          .expect(201)
      ).body as OrganizationMembershipSummary;
      await http()
        .post(`/api/v1/admin/organizations/${organization.id}/review`)
        .set('Authorization', reviewer.auth)
        .send({ decision: 'approve' })
        .expect(200);
      const org = `/api/v1/organizations/${organization.id}`;
      const route = (
        await http()
          .post(`${org}/routes`)
          .set('Authorization', owner.auth)
          .send({
            name: 'Valencia – Mérida',
            stops: [
              { stopId: valencia.id, minutesFromOrigin: 0 },
              { stopId: merida.id, minutesFromOrigin: 600 },
            ],
          })
          .expect(201)
      ).body as Route;
      const routeUrl = `${org}/routes/${route.id}`;
      await http()
        .put(`${routeUrl}/fares`)
        .set('Authorization', owner.auth)
        .send({
          fares: [{ fromStopId: valencia.id, toStopId: merida.id, amount: '25', currency: 'USD' }],
        })
        .expect(200);
      const today = todayInVenezuela();
      const scheduled = (
        await http()
          .post(`${routeUrl}/schedules`)
          .set('Authorization', owner.auth)
          .send({
            departureTime: '21:00',
            daysOfWeek: [0, 1, 2, 3, 4, 5, 6],
            validFrom: today,
            serviceClass: 'standard',
            seats: 40,
          })
          .expect(201)
      ).body as Route;
      await http()
        .post(`${routeUrl}/status`)
        .set('Authorization', owner.auth)
        .send({ status: 'active' })
        .expect(200);
      const date = addDays(today, 3);
      const passenger = await signIn();
      const book = async (seats: string[]) =>
        (
          await http()
            .post('/api/v1/bookings')
            .set('Authorization', passenger.auth)
            .send({
              scheduleId: scheduled.schedules[0]!.id,
              serviceDate: date,
              fromStopId: valencia.id,
              toStopId: merida.id,
              passengers: seats.map((seatNumber) => ({
                seatNumber,
                firstName: 'Rosa',
                lastName: `Pasajera ${run}`,
                documentType: 'V',
                documentNumber: `${randomInt(10_000_000, 30_000_000)}`,
              })),
            })
            .expect(201)
        ).body as Booking;
      const payUsdt = async (booking: Booking, amount?: string) => {
        const payment = (
          await http()
            .post(`/api/v1/me/bookings/${booking.id}/payments`)
            .set('Authorization', passenger.auth)
            .send({ method: 'usdt' })
            .expect(201)
        ).body as Payment;
        const after = (
          await http()
            .post(`/api/v1/me/payments/${payment.id}/simulate`)
            .set('Authorization', passenger.auth)
            .send(amount ? { amount } : {})
            .expect(200)
        ).body as Booking;
        return { payment, booking: after };
      };
      const settlement = async (auth = owner.auth) =>
        (await http().get(`${org}/settlement`).set('Authorization', auth).expect(200))
          .body as OrganizationSettlement;

      // --- The platform policy: admins read and edit it; reviewers cannot.
      const platformPolicy = (
        await http()
          .get('/api/v1/admin/settlement-policy')
          .set('Authorization', admin.auth)
          .expect(200)
      ).body as SettlementPolicy;
      const putPlatform = (body: object, auth = admin.auth) =>
        http().put('/api/v1/admin/settlement-policy').set('Authorization', auth).send(body);
      await putPlatform(platformPolicy, reviewer.auth).expect(403);
      await putPlatform({ ...platformPolicy, commissionRate: '120' }).expect(400);
      await putPlatform({ ...platformPolicy, refundTiers: [] }).expect(400);
      await putPlatform({
        ...platformPolicy,
        refundTiers: [
          { hoursBefore: 2, percent: 50 },
          { hoursBefore: 48, percent: 100 },
        ],
      }).expect(400);
      // Saving the same values back leaves the shared default untouched for other tests.
      expect((await putPlatform(platformPolicy).expect(200)).body).toEqual(platformPolicy);

      // --- Nothing earned yet: the platform default applies.
      expect(await settlement()).toEqual({
        organizationId: organization.id,
        commissionRate: platformPolicy.commissionRate,
        commissionOverride: null,
        refundTiers: platformPolicy.refundTiers,
        refundTiersOverride: null,
        suburbanRefundTiers: platformPolicy.suburbanRefundTiers,
        rideCancellation: platformPolicy.rideCancellation,
        acceptsTripPacks: false,
        paymentCollection: 'platform',
        balances: [],
        drivers: [],
      });
      // Active bus companies are listed for the admins before their first sale.
      expect(
        (
          (
            await http()
              .get('/api/v1/admin/settlements')
              .set('Authorization', admin.auth)
              .expect(200)
          ).body as AdminSettlementSummary[]
        ).find((s) => s.organization.id === organization.id),
      ).toMatchObject({ commissionRate: platformPolicy.commissionRate, balances: [] });
      // Non-members do not see it; platform reviewers cannot touch money.
      await http().get(`${org}/settlement`).set('Authorization', passenger.auth).expect(404);
      await http().get('/api/v1/admin/settlements').set('Authorization', reviewer.auth).expect(403);

      // --- An agreed policy for this operator applies to bookings paid from then on.
      const policy = (
        commissionRate: string | null | number,
        auth = admin.auth,
        refundTiers: object[] | null = null,
      ) =>
        http()
          .put(`/api/v1/admin/organizations/${organization.id}/policy`)
          .set('Authorization', auth)
          .send({ commissionRate, refundTiers });
      await policy('10', admin.auth, [{ hoursBefore: 24, percent: 90 }])
        .expect(200)
        .expect((res) =>
          expect(res.body).toMatchObject({
            commissionRate: '10.00',
            commissionOverride: '10.00',
            refundTiers: [{ hoursBefore: 24, percent: 90 }],
          }),
        );

      // --- Two seats at 10 % (ADR-029): 50.00 fares + 5.00 fee = 55.00 paid, 50.00 earned.
      const first = await payUsdt(await book(['1', '2']));
      expect(first.booking.status).toBe('confirmed');
      // A repeated notification does not earn twice.
      await http()
        .post(`/api/v1/me/payments/${first.payment.id}/simulate`)
        .set('Authorization', passenger.auth)
        .send({})
        .expect(200);

      // --- A new commission applies to bookings paid from then on.
      await policy('8.5', reviewer.auth).expect(403);
      await policy('101').expect(400);
      await policy('8.555').expect(400);
      await policy(8).expect(400);
      await policy('8.5', admin.auth, [{ hoursBefore: 24, percent: 101 }]).expect(400);
      await policy('8.5', admin.auth)
        .expect(200)
        .expect((res) =>
          expect(res.body).toMatchObject({ commissionRate: '8.50', commissionOverride: '8.50' }),
        );
      await payUsdt(await book(['3']));

      expect((await settlement()).balances).toEqual([
        {
          currency: 'USD',
          gross: '82.13',
          commission: '7.13',
          earned: '75.00',
          collected: '0.00',
          paidOut: '0.00',
          received: '0.00',
          forDrivers: '0.00',
          balance: '75.00',
        },
      ]);
      const entries = (
        await http().get(`${org}/settlement/entries`).set('Authorization', owner.auth).expect(200)
      ).body as SettlementEntry[];
      expect(
        entries.map((e) => [e.seats, e.gross, e.commissionRate, e.commission, e.earned]),
      ).toEqual([
        [1, '27.13', '8.50', '2.13', '25.00'],
        [2, '55.00', '10.00', '5.00', '50.00'],
      ]);
      expect(entries[0]).toMatchObject({ route: { id: route.id }, serviceDate: date });
      await http()
        .get(`${org}/settlement/entries`)
        .query({ month: '2026-13' })
        .set('Authorization', owner.auth)
        .expect(400);
      expect(
        (
          await http()
            .get(`${org}/settlement/entries`)
            .query({ month: '2001-01' })
            .set('Authorization', owner.auth)
            .expect(200)
        ).body,
      ).toEqual([]);

      // The list pages (newest first) and the totals come from their own call, whatever the page.
      const second = (
        await http()
          .get(`${org}/settlement/entries`)
          .query({ limit: 1, offset: 1 })
          .set('Authorization', owner.auth)
          .expect(200)
      ).body as SettlementEntry[];
      expect(second.map((e) => e.seats)).toEqual([2]);
      await http()
        .get(`${org}/settlement/entries`)
        .query({ limit: 101 })
        .set('Authorization', owner.auth)
        .expect(400);
      expect(
        (
          await http()
            .get(`${org}/settlement/entries/summary`)
            .set('Authorization', owner.auth)
            .expect(200)
        ).body,
      ).toEqual([
        { currency: 'USD', sales: 2, gross: '82.13', commission: '7.13', earned: '75.00' },
      ]);
      expect(
        (
          await http()
            .get(`${org}/settlement/entries/summary`)
            .query({ month: '2001-01' })
            .set('Authorization', owner.auth)
            .expect(200)
        ).body,
      ).toEqual([]);

      // The split by partner (ADR-209): without units assigned, everything is "no partner".
      const partners = (
        await http().get(`${org}/settlement/partners`).set('Authorization', owner.auth).expect(200)
      ).body as PartnerEarnings[];
      expect(partners).toEqual([
        {
          partnerName: null,
          plates: [],
          currency: 'USD',
          entries: 2,
          seats: 3,
          gross: '82.13',
          commission: '7.13',
          earned: '75.00',
        },
      ]);
      await http()
        .get(`${org}/settlement/partners`)
        .query({ month: '2026-13' })
        .set('Authorization', owner.auth)
        .expect(400);

      // --- Payouts: never more than the balance in that currency; voided ones give it back.
      const payout = (body: object, auth = admin.auth) =>
        http()
          .post(`/api/v1/admin/organizations/${organization.id}/payouts`)
          .set('Authorization', auth)
          .send({ method: 'bank_transfer', reference: 'TRF-001', ...body });
      await payout({ currency: 'USD', amount: '10' }, reviewer.auth).expect(403);
      await payout({ currency: 'USD', amount: '0' }).expect(400);
      await payout({ currency: 'EUR', amount: '10' }).expect(400);
      await payout({ currency: 'VES', amount: '1' })
        .expect(409)
        .expect((res) => expect(res.body.error.reason).toBe('PAYOUT_EXCEEDS_BALANCE'));
      await payout({ currency: 'USD', amount: '75.01' }).expect(409);
      const wrong = (await payout({ currency: 'USD', amount: '60' }).expect(201)).body as Payout;
      expect(wrong).toMatchObject({ amount: '60.00', currency: 'USD', voidedAt: null });
      expect((await settlement()).balances[0]).toMatchObject({
        paidOut: '60.00',
        balance: '15.00',
      });
      const voidPayout = (id: string) =>
        http()
          .post(`/api/v1/admin/payouts/${id}/void`)
          .set('Authorization', admin.auth)
          .send({ reason: 'Monto equivocado' });
      // Voiding is a request that another finance person approves (ADR-211).
      const approveVoid = async (id: string) =>
        (
          await http()
            .post(`/api/v1/admin/payouts/${id}/void/approve`)
            .set('Authorization', admin2.auth)
            .expect(200)
        ).body as Payout;
      const requested = (await voidPayout(wrong.id).expect(200)).body as Payout;
      expect(requested.voidedAt).toBeNull();
      expect(requested.voidRequest).toMatchObject({ reason: 'Monto equivocado', approvedBy: 0 });
      // Until approved it still counts against the balance.
      expect((await settlement()).balances[0]).toMatchObject({ paidOut: '60.00' });
      expect((await approveVoid(wrong.id)).voidedAt).not.toBeNull();
      await voidPayout(wrong.id)
        .expect(409)
        .expect((res) => expect(res.body.error.reason).toBe('PAYOUT_ALREADY_VOIDED'));
      await voidPayout(randomUUID()).expect(404);
      // One bank transfer cannot back two payouts (ADR-207); a voided one frees its reference.
      const dupFirst = (
        await payout({ currency: 'USD', amount: '5', reference: 'TRF-DUP' }).expect(201)
      ).body as Payout;
      await payout({ currency: 'USD', amount: '5', reference: ' trf-dup ' }).expect(409);
      await voidPayout(dupFirst.id).expect(200);
      await approveVoid(dupFirst.id);
      // A payout over the threshold needs another finance person to approve it (ADR-211).
      const approvalSettings = (thresholdUsd: string) =>
        http()
          .put('/api/v1/admin/payout-approval')
          .set('Authorization', admin.auth)
          .send({ thresholdUsd, thresholdVes: '4000.00', approvalsRequired: 1 });
      await approvalSettings('70.00').expect(200);
      const big = (
        await payout({ currency: 'USD', amount: '75.00', note: 'Semana 44' }).expect(201)
      ).body as Payout;
      await approvalSettings('100.00').expect(200);
      expect(big.approval).toEqual({ needed: 1, approvedBy: 0 });
      const approve = (auth: string) =>
        http().post(`/api/v1/admin/payouts/${big.id}/approve`).set('Authorization', auth);
      await approve(reviewer.auth).expect(403);
      await approve(admin.auth)
        .expect(409)
        .expect((res) => expect(res.body.error.reason).toBe('PAYOUT_CANNOT_APPROVE_OWN'));
      expect(((await approve(admin2.auth).expect(200)).body as Payout).approval).toEqual({
        needed: 1,
        approvedBy: 1,
      });
      await approve(admin2.auth)
        .expect(409)
        .expect((res) => expect(res.body.error.reason).toBe('PAYOUT_ALREADY_APPROVED'));
      expect((await settlement()).balances[0]).toMatchObject({
        paidOut: '75.00',
        balance: '0.00',
      });
      const history = (
        await http().get(`${org}/payouts`).set('Authorization', owner.auth).expect(200)
      ).body as Payout[];
      expect(history.map((p) => [p.amount, p.voidedAt !== null, p.note])).toEqual([
        ['75.00', false, 'Semana 44'],
        ['5.00', true, null],
        ['60.00', true, null],
      ]);

      // --- The admin overview lists the operator with its balance.
      const overview = (
        await http().get('/api/v1/admin/settlements').set('Authorization', admin.auth).expect(200)
      ).body as AdminSettlementSummary[];
      expect(overview.find((s) => s.organization.id === organization.id)).toMatchObject({
        organization: { name: `Liquidaciones ${run}`, type: 'bus_company' },
        commissionOverride: '8.50',
        balances: [{ currency: 'USD', balance: '0.00' }],
      });

      expect(
        (
          await http()
            .get(`/api/v1/admin/organizations/${organization.id}/settlement`)
            .set('Authorization', admin.auth)
            .expect(200)
        ).body,
      ).toMatchObject({ organization: { id: organization.id }, commissionRate: '8.50' });
      await http()
        .get(`/api/v1/admin/organizations/${randomUUID()}/settlement`)
        .set('Authorization', admin.auth)
        .expect(404);

      // Back to the default: earned entries keep their rate.
      await policy(null).expect(200);
      expect(await settlement()).toMatchObject({
        commissionRate: platformPolicy.commissionRate,
        commissionOverride: null,
        refundTiersOverride: null,
      });

      // --- Refunds: short money is refunded; platform admins mark it as sent back.
      const short = await payUsdt(await book(['4']), '5.00');
      expect(short.booking.payment).toMatchObject({ status: 'refund_due' });
      const queue = (
        await http().get('/api/v1/admin/refunds').set('Authorization', admin.auth).expect(200)
      ).body as RefundDuePayment[];
      expect(queue.find((r) => r.paymentId === short.payment.id)).toMatchObject({
        bookingCode: short.booking.code,
        organization: { id: organization.id },
        payer: { email: passenger.email },
        method: 'usdt',
        // The fare plus the service fee in force when it was held.
        amount: short.booking.total.amount,
        receivedAmount: '5.00',
      });
      const refund = (paymentId: string, auth = admin.auth) =>
        http()
          .post(`/api/v1/admin/refunds/${paymentId}`)
          .set('Authorization', auth)
          .send({ reference: '0xREFUND' });
      await refund(short.payment.id, reviewer.auth).expect(403);
      await refund(first.payment.id)
        .expect(409)
        .expect((res) => expect(res.body.error.reason).toBe('PAYMENT_NOT_REFUND_DUE'));
      await refund(randomUUID()).expect(404);
      await refund(short.payment.id).expect(204);
      await refund(short.payment.id).expect(409);
      const queueAfter = (
        await http().get('/api/v1/admin/refunds').set('Authorization', admin.auth).expect(200)
      ).body as RefundDuePayment[];
      expect(queueAfter.some((r) => r.paymentId === short.payment.id)).toBe(false);

      // The passenger sees the refund once the booking is no longer held.
      await db
        .update(bookings)
        .set({ status: 'expired', expiresAt: sql`now() - interval '1 minute'` })
        .where(eq(bookings.id, short.booking.id));
      const seen = (
        await http()
          .get(`/api/v1/me/bookings/${short.booking.id}`)
          .set('Authorization', passenger.auth)
          .expect(200)
      ).body as Booking;
      expect(seen.payment).toMatchObject({ id: short.payment.id, status: 'refunded' });
      // A refunded payment is not confirmed by money reported again.
      await http()
        .post(`/api/v1/me/payments/${short.payment.id}/simulate`)
        .set('Authorization', passenger.auth)
        .send({})
        .expect(200);
      expect(
        (
          (
            await http()
              .get(`/api/v1/me/bookings/${short.booking.id}`)
              .set('Authorization', passenger.auth)
              .expect(200)
          ).body as Booking
        ).payment,
      ).toMatchObject({ status: 'refunded' });
      // Nothing was earned for the unpaid booking.
      expect((await settlement()).balances[0]).toMatchObject({ gross: '82.13' });

      // The daily reconciliation (ADR-213): reviewers cannot read it, finance sees what differs.
      await http()
        .get('/api/v1/admin/reconciliation')
        .set('Authorization', reviewer.auth)
        .expect(403);
      const reconciliation = app.get(ReconciliationService);
      const stuckOf = async () =>
        (
          (
            await http()
              .get('/api/v1/admin/reconciliation')
              .set('Authorization', admin.auth)
              .expect(200)
          ).body as ReconciliationReport
        ).findings.find((f) => f.check === 'approval_stuck');
      expect((await stuckOf())?.examples ?? []).not.toContain(big.id);
      // A payout that has waited three days for its approval is flagged, and told once.
      await db
        .update(payouts)
        .set({ approvedBy: [], createdAt: new Date(Date.now() - 3 * 24 * 60 * 60_000) })
        .where(eq(payouts.id, big.id));
      expect((await stuckOf())?.examples).toContain(big.id);
      expect(await reconciliation.run()).toBe(true);
      expect(await reconciliation.run()).toBe(false);
    },
  );
});
