import { randomInt, randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import {
  presetLayout,
  type AuthResponse,
  type AvailablePaymentMethods,
  type PaymentCollectionGaps,
  type Booking,
  type DriverDebt,
  type DriverDebtReceipt,
  type DriverDebtReport,
  type DriverDebtReportForReview,
  type IndependentLine,
  type Organization,
  type OrganizationMembershipSummary,
  type OtpChallengeResponse,
  type Payment,
  type PaymentAccount,
  type PaymentOption,
  type AdminCollectionRequest,
  type OrganizationCollectionRequests,
  type OrganizationSettlement,
  type PaymentReview,
  type Payout,
  type RefundDuePayment,
  type Route,
  type SeatLayout,
  type Stop,
} from '@vtp/shared-types';
import { and, eq } from 'drizzle-orm';
import request from 'supertest';
import { DatabaseService } from '../src/database/database.service.js';
import { setOfficialRate } from './support/official-rate.js';
import { bookings } from '../src/modules/bookings/bookings.schema.js';
import { users } from '../src/modules/identity/identity.schema.js';
import type { OtpMessage, OtpSender } from '../src/modules/identity/otp/otp-sender.js';
import { addDays, todayInVenezuela } from '../src/modules/network/departures.js';
import { notifications } from '../src/modules/notifications/notifications.schema.js';
import { NotificationsService } from '../src/modules/notifications/notifications.service.js';
import { vehicles } from '../src/modules/fleet/fleet.schema.js';
import { paymentAccounts, payments } from '../src/modules/payments/payments.schema.js';
import { memberships } from '../src/modules/organizations/organizations.schema.js';
import { recordRideCommission } from '../src/modules/settlements/ledger.js';
import { settlementEntries } from '../src/modules/settlements/settlements.schema.js';
import { taxiRides } from '../src/modules/taxi/taxi.schema.js';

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

describe.runIf(expectDatabase)('Manual payments (e2e)', () => {
  let app: NestExpressApplication;
  const otp = new CapturingOtpSender();
  const http = () => request(app.getHttpServer());
  const run = randomUUID().slice(0, 8);
  const previousProvider = process.env.PAYMENT_PROVIDER;

  beforeAll(async () => {
    process.env.AUTH_RATE_LIMIT_MAX = '1000';
    process.env.RATE_LIMIT_MAX = '10000';
    process.env.OTP_RESEND_SECONDS = '0';
    process.env.OTP_MAX_PER_HOUR = '100';
    process.env.PAYMENT_PROVIDER = 'manual';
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
    if (previousProvider === undefined) delete process.env.PAYMENT_PROVIDER;
    else process.env.PAYMENT_PROVIDER = previousProvider;
  });

  const signIn = async (email = `manual-pay-${randomUUID()}@example.com`) => {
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

  const reason = (res: request.Response) =>
    (res.body as { error: { reason?: string } }).error.reason;

  const passenger = (seatNumber: string, n = randomInt(10_000_000, 30_000_000)) => ({
    seatNumber,
    firstName: 'Ana',
    lastName: `Viajera ${run}`,
    documentType: 'V',
    documentNumber: `${n}`,
  });

  it(
    'shows the platform accounts, holds the seats while staff verify, and confirms or rejects',
    { timeout: 30_000 },
    async () => {
      // --- Setup: an approved bus company with a published route priced in dollars.
      const reviewer = await signIn();
      const db = app.get(DatabaseService).db;
      await db
        .update(users)
        .set({ platformRole: 'reviewer' })
        .where(eq(users.id, reviewer.user.id));
      const stop = async (name: string) =>
        (
          await http()
            .post('/api/v1/admin/stops')
            .set('Authorization', reviewer.auth)
            .send({ kind: 'terminal', name: `${name} ${run}`, city: name, state: 'Estado' })
            .expect(201)
        ).body as Stop;
      const [caracas, maracaibo] = [await stop('Caracas'), await stop('Maracaibo')];
      const owner = await signIn();
      const { organization } = (
        await http()
          .post('/api/v1/organizations')
          .set('Authorization', owner.auth)
          .send({
            type: 'bus_company',
            legalName: `Pagos ${run}`,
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
      const layout = (
        await http()
          .post(`${org}/seat-layouts`)
          .set('Authorization', owner.auth)
          .send(presetLayout('sleeper_2_1'))
          .expect(201)
      ).body as SeatLayout;
      const route = (
        await http()
          .post(`${org}/routes`)
          .set('Authorization', owner.auth)
          .send({
            name: 'Caracas – Maracaibo',
            stops: [
              { stopId: caracas.id, minutesFromOrigin: 0 },
              { stopId: maracaibo.id, minutesFromOrigin: 630 },
            ],
          })
          .expect(201)
      ).body as Route;
      const routeUrl = `${org}/routes/${route.id}`;
      await http()
        .put(`${routeUrl}/fares`)
        .set('Authorization', owner.auth)
        .send({
          fares: [
            { fromStopId: caracas.id, toStopId: maracaibo.id, amount: '20', currency: 'USD' },
          ],
        })
        .expect(200);
      const today = todayInVenezuela();
      const scheduled = (
        await http()
          .post(`${routeUrl}/schedules`)
          .set('Authorization', owner.auth)
          .send({
            departureTime: '23:00',
            daysOfWeek: [0, 1, 2, 3, 4, 5, 6],
            validFrom: today,
            serviceClass: 'sleeper',
            seatLayoutId: layout.id,
          })
          .expect(201)
      ).body as Route;
      const scheduleId = scheduled.schedules[0]!.id;
      await http()
        .post(`${routeUrl}/status`)
        .set('Authorization', owner.auth)
        .send({ status: 'active' })
        .expect(200);
      const date = addDays(today, 2);
      const book = async (auth: string, seats: string[]) =>
        (
          await http()
            .post('/api/v1/bookings')
            .set('Authorization', auth)
            .send({
              scheduleId,
              serviceDate: date,
              fromStopId: caracas.id,
              toStopId: maracaibo.id,
              passengers: seats.map((seat) => passenger(seat)),
            })
            .expect(201)
        ).body as Booking;
      const admin = await signIn();
      await db.update(users).set({ platformRole: 'admin' }).where(eq(users.id, admin.user.id));
      const asAdmin = (req: request.Test) => req.set('Authorization', admin.auth);
      const options = (auth: string, bookingId: string) =>
        http().get(`/api/v1/me/bookings/${bookingId}/payment-options`).set('Authorization', auth);
      const pay = (auth: string, bookingId: string, method: string) =>
        http()
          .post(`/api/v1/me/bookings/${bookingId}/payments`)
          .set('Authorization', auth)
          .send({ method });
      // Operation numbers are unique per payment, so each run uses its own.
      const opSuffix = String(Date.now()).slice(-8);
      const operation = (n: string) => `${n}${opSuffix}`;
      const report = (auth: string, paymentId: string, operationNumber = operation('1')) =>
        http()
          .post(`/api/v1/me/payments/${paymentId}/report`)
          .set('Authorization', auth)
          .send({ operationNumber });
      const queue = async () =>
        (await asAdmin(http().get('/api/v1/admin/payments/review')).expect(200))
          .body as PaymentReview[];

      // --- Accounts: only admins edit them; each method needs all its fields.
      await asAdmin(http().delete('/api/v1/admin/payment-accounts/pix'));
      await asAdmin(http().delete('/api/v1/admin/payment-accounts/bank_transfer'));
      await http()
        .put('/api/v1/admin/payment-accounts/usdt')
        .set('Authorization', owner.auth)
        .send({ fields: { network: 'TRON', address: 'T123' }, active: true })
        .expect(403);
      await asAdmin(http().put('/api/v1/admin/payment-accounts/pago_movil'))
        .send({ fields: { bank: '0102 – Banco de Venezuela' }, active: true })
        .expect(400);
      const account = (
        await asAdmin(http().put('/api/v1/admin/payment-accounts/pago_movil'))
          .send({
            fields: {
              bank: ' 0102 – Banco de Venezuela ',
              phone: '0414-1234567',
              document: 'J-12345678-9',
            },
            active: true,
          })
          .expect(200)
      ).body as PaymentAccount;
      expect(account.fields.bank).toBe('0102 – Banco de Venezuela');
      // Concurrent edits to the same method are serialized/upserted, never a duplicate-key 500.
      const concurrentAccounts = await Promise.all([
        asAdmin(http().put('/api/v1/admin/payment-accounts/pago_movil')).send({
          fields: {
            bank: '0102 – Banco de Venezuela',
            phone: '0414-1111111',
            document: 'J-12345678-9',
          },
          active: true,
        }),
        asAdmin(http().put('/api/v1/admin/payment-accounts/pago_movil')).send({
          fields: {
            bank: '0102 – Banco de Venezuela',
            phone: '0414-2222222',
            document: 'J-12345678-9',
          },
          active: true,
        }),
      ]);
      expect(concurrentAccounts.map((r) => r.status)).toEqual([200, 200]);
      // Restore the canonical account used by the payment-flow assertions below.
      await asAdmin(http().put('/api/v1/admin/payment-accounts/pago_movil'))
        .send({
          fields: {
            bank: '0102 – Banco de Venezuela',
            phone: '0414-1234567',
            document: 'J-12345678-9',
          },
          active: true,
        })
        .expect(200);
      await asAdmin(http().put('/api/v1/admin/payment-accounts/usdt'))
        .send({
          fields: { network: 'TRON (TRC-20)', address: 'TQn9Y2khEsLJW1ChVWFMSMeRDow5KcbLSE' },
          active: false,
        })
        .expect(200);
      expect(
        (
          (await asAdmin(http().get('/api/v1/admin/payment-accounts')).expect(200))
            .body as PaymentAccount[]
        ).map((a) => [a.method, a.active]),
      ).toEqual([
        ['pago_movil', true],
        ['usdt', false],
      ]);

      // Bolívares at the BCV's official rate (ADR-048), the same in every e2e file.
      await setOfficialRate(app);

      // --- Only active accounts are offered; the instructions are the account and the concept.
      const ana = await signIn();
      const held = await book(ana.auth, ['1']);
      expect(
        ((await options(ana.auth, held.id).expect(200)).body as PaymentOption[]).map(
          (o) => o.method,
        ),
      ).toEqual(['pago_movil']);
      await pay(ana.auth, held.id, 'usdt').expect(409);
      const first = (await pay(ana.auth, held.id, 'pago_movil').expect(201)).body as Payment;
      expect(first).toMatchObject({
        manual: true,
        simulated: false,
        // 2 × 20.00 + the 15 % service fee on top (ADR-029) = 46.00 at 18.25 Bs/US$.
        amount: '839.50',
        currency: 'VES',
      });
      expect(first.instructions).toEqual([
        { key: 'bank', label: 'Banco', value: '0102 – Banco de Venezuela' },
        { key: 'phone', label: 'Teléfono', value: '0414-1234567' },
        { key: 'document', label: 'RIF o cédula', value: 'J-12345678-9' },
        { key: 'reference', label: 'Concepto o referencia', value: first.reference },
      ]);
      await http()
        .post(`/api/v1/me/payments/${first.id}/simulate`)
        .set('Authorization', ana.auth)
        .send({})
        .expect(404);

      // --- "I paid": the seats stay held for the review; no other payment starts meanwhile.
      const stranger = await signIn();
      await report(stranger.auth, first.id).expect(404);
      const reported = (await report(ana.auth, first.id).expect(200)).body as Booking;
      expect(reported.status).toBe('held');
      expect(reported.payment).toMatchObject({
        status: 'reported',
        payerReference: operation('1'),
      });
      expect(Date.parse(reported.expiresAt!) - Date.now()).toBeGreaterThan(5 * 3_600_000);
      await report(ana.auth, first.id).expect(409);
      await pay(ana.auth, held.id, 'pago_movil').expect(409);

      // --- Staff do not find it: Ana is told why and can pay again.
      const waiting = await queue();
      const item = waiting.find((r) => r.payment.id === first.id)!;
      expect(item).toMatchObject({
        booking: { code: held.code, status: 'held' },
        operator: { id: organization.id },
        payer: { email: ana.email },
      });
      await http()
        .post(`/api/v1/admin/payments/${first.id}/reject`)
        .set('Authorization', owner.auth)
        .send({ reason: 'No llegó.' })
        .expect(403);
      const rejected = (
        await asAdmin(http().post(`/api/v1/admin/payments/${first.id}/reject`))
          .send({ reason: 'No llegó ningún pago con esa referencia.' })
          .expect(200)
      ).body as Payment;
      expect(rejected).toMatchObject({
        status: 'rejected',
        rejectionReason: 'No llegó ningún pago con esa referencia.',
      });
      await asAdmin(http().post(`/api/v1/admin/payments/${first.id}/confirm`))
        .send({})
        .expect(409);
      const afterReject = (
        await http()
          .get(`/api/v1/me/bookings/${held.id}`)
          .set('Authorization', ana.auth)
          .expect(200)
      ).body as Booking;
      expect(afterReject.payment).toMatchObject({ status: 'rejected' });
      expect(Date.parse(afterReject.expiresAt!) - Date.now()).toBeLessThan(16 * 60_000);
      await app.get(NotificationsService).settled();
      expect(
        await db
          .select({ kind: notifications.kind })
          .from(notifications)
          .where(and(eq(notifications.userId, ana.user.id), eq(notifications.reference, held.id))),
      ).toEqual([{ kind: 'payment_rejected' }]);

      // --- Second try: found, the booking is confirmed and the operator earns it.
      const second = (await pay(ana.auth, held.id, 'pago_movil').expect(201)).body as Payment;
      await report(ana.auth, second.id, operation('2')).expect(200);
      // Two simultaneous staff confirmations must still confirm once and create one ledger entry.
      const confirmations = await Promise.all([
        asAdmin(http().post(`/api/v1/admin/payments/${second.id}/confirm`)).send({}),
        asAdmin(http().post(`/api/v1/admin/payments/${second.id}/confirm`)).send({}),
      ]);
      expect(confirmations.map((response) => response.status).sort()).toEqual(
        expect.arrayContaining([200]),
      );
      expect(
        confirmations.every((response) => response.status === 200 || response.status === 409),
      ).toBe(true);
      for (const response of confirmations.filter((item) => item.status === 200)) {
        expect((response.body as Payment).status).toBe('confirmed');
      }
      const paid = (
        await http()
          .get(`/api/v1/me/bookings/${held.id}`)
          .set('Authorization', ana.auth)
          .expect(200)
      ).body as Booking;
      expect(paid.status).toBe('confirmed');
      expect(paid.passengers[0]!.ticket).not.toBeNull();
      expect(
        await db.select().from(settlementEntries).where(eq(settlementEntries.bookingId, held.id)),
      ).toHaveLength(1);
      expect((await queue()).some((r) => r.payment.id === second.id)).toBe(false);

      // --- Only a few bookings of one person keep their seats for review (ADR-166): from the third
      // on, reporting records the payment but the hold keeps its normal time.
      const cesar = await signIn();
      const reviewed: Booking[] = [];
      for (const [index, seat] of ['6', '7', '8'].entries()) {
        const booking = await book(cesar.auth, [seat]);
        const payment = (await pay(cesar.auth, booking.id, 'pago_movil').expect(201))
          .body as Payment;
        reviewed.push(
          (await report(cesar.auth, payment.id, operation(`c${index}`)).expect(200))
            .body as Booking,
        );
      }
      expect(Date.parse(reviewed[1]!.expiresAt!) - Date.now()).toBeGreaterThan(60 * 60_000);
      expect(Date.parse(reviewed[2]!.expiresAt!) - Date.now()).toBeLessThan(16 * 60_000);

      // --- A request cleans up only the caller's own stale payments (ADR-167): the periodic sweep
      // does everyone's. Dora's hold ran out, so her pending payment is stale.
      const dora = await signIn();
      const eli = await signIn();
      const doraBooking = await book(dora.auth, ['9']);
      const doraPayment = (await pay(dora.auth, doraBooking.id, 'pago_movil').expect(201))
        .body as Payment;
      await db.update(bookings).set({ status: 'expired' }).where(eq(bookings.id, doraBooking.id));
      const eliBooking = await book(eli.auth, ['10']);
      await pay(eli.auth, eliBooking.id, 'pago_movil').expect(201);
      const statusOf = async () =>
        (await db.select().from(payments).where(eq(payments.id, doraPayment.id)))[0]!.status;
      expect(await statusOf()).toBe('pending');
      await options(dora.auth, doraBooking.id).expect(409);
      expect(await statusOf()).toBe('cancelled');

      // --- Short money goes to refunds instead of confirming.
      const luis = await signIn();
      const short = await book(luis.auth, ['2']);
      const shortPayment = (await pay(luis.auth, short.id, 'pago_movil').expect(201))
        .body as Payment;
      await report(luis.auth, shortPayment.id).expect(200);
      expect(
        (
          (
            await asAdmin(http().post(`/api/v1/admin/payments/${shortPayment.id}/confirm`))
              .send({ receivedAmount: '700' })
              .expect(200)
          ).body as Payment
        ).status,
      ).toBe('refund_due');
      const [shortBooking] = await db.select().from(bookings).where(eq(bookings.id, short.id));
      expect(shortBooking!.status).toBe('held');

      // --- The same operation number cannot pay two things, and staff cannot verify their own payment.
      const staffBooking = await book(admin.auth, ['4']);
      const staffPayment = (await pay(admin.auth, staffBooking.id, 'pago_movil').expect(201))
        .body as Payment;
      await report(admin.auth, staffPayment.id, operation('1')).expect(409);
      await report(admin.auth, staffPayment.id, operation('3')).expect(200);
      await asAdmin(http().post(`/api/v1/admin/payments/${staffPayment.id}/confirm`))
        .send({})
        .expect(409);

      // Two reports of the same new number at the same moment: the database lets only one in.
      const racerA = await signIn();
      const racerB = await signIn();
      const raceA = await book(racerA.auth, ['11']);
      const raceB = await book(racerB.auth, ['12']);
      const payA = (await pay(racerA.auth, raceA.id, 'pago_movil').expect(201)).body as Payment;
      const payB = (await pay(racerB.auth, raceB.id, 'pago_movil').expect(201)).body as Payment;
      const raced = await Promise.all([
        report(racerA.auth, payA.id, operation('9')),
        report(racerB.auth, payB.id, operation('9')),
      ]);
      expect(raced.map((r) => r.status).sort()).toEqual([200, 409]);

      // --- An inactive account stops the method; no account at all: nothing to offer.
      await asAdmin(http().put('/api/v1/admin/payment-accounts/pago_movil'))
        .send({ fields: account.fields, active: false })
        .expect(200);
      expect((await options(luis.auth, short.id).expect(200)).body).toEqual([]);
      await asAdmin(http().put('/api/v1/admin/payment-accounts/pago_movil'))
        .send({ fields: account.fields, active: true })
        .expect(200);

      // === The company collects itself (ADR-027, second step) ===
      const balanceUsd = async () =>
        (
          (await http().get(`${org}/settlement`).set('Authorization', owner.auth).expect(200))
            .body as OrganizationSettlement
        ).balances.find((b) => b.currency === 'USD')!;
      const before = await balanceUsd();

      // --- The company asks to collect with its own accounts (ADR-192).
      const reasonOf = (res: request.Response) =>
        (res.body as { error: { reason?: string } }).error.reason;
      const asOwner = (req: request.Test) => req.set('Authorization', owner.auth);
      // The organization's own switch for a released method (it used to fail validation).
      await asOwner(http().put(`${org}/payment-methods/pago_movil`))
        .send({ use: false })
        .expect(200);
      await asOwner(http().put(`${org}/payment-methods/pago_movil`))
        .send({ use: true })
        .expect(200);
      // Account data is checked by format, with a message that names the field.
      await asOwner(http().put(`${org}/payment-accounts/pago_movil`))
        .send({
          fields: { bank: '0105 – Banco Mercantil', phone: '123', document: 'J-30111222-3' },
          active: true,
        })
        .expect(400);
      const note = 'Queremos recibir los pagos de nuestros pasajeros directo en el banco.';
      // No active account yet: nothing could be offered, so it cannot be requested.
      expect(
        reasonOf(
          await asOwner(http().post(`${org}/collection-requests`))
            .send({ note })
            .expect(409),
        ),
      ).toBe('COLLECTION_REQUEST_NEEDS_ACCOUNT');
      await asOwner(http().put(`${org}/payment-accounts/pago_movil`))
        .send({
          fields: {
            bank: '0105 – Banco Mercantil',
            phone: '0412-9998877',
            document: 'J-30111222-3',
          },
          active: true,
        })
        .expect(200);
      await asOwner(http().post(`${org}/collection-requests`))
        .send({ note: 'corto' })
        .expect(400);
      const requested = (
        await asOwner(http().post(`${org}/collection-requests`))
          .send({ note })
          .expect(201)
      ).body as OrganizationCollectionRequests;
      expect(requested).toMatchObject({ paymentCollection: 'platform', activeAccounts: 1 });
      expect(requested.requests[0]).toMatchObject({ status: 'pending', note });
      // One at a time, and only members see them.
      expect(
        reasonOf(
          await asOwner(http().post(`${org}/collection-requests`))
            .send({ note })
            .expect(409),
        ),
      ).toBe('COLLECTION_REQUEST_PENDING');
      const memberless = await signIn();
      await http()
        .get(`${org}/collection-requests`)
        .set('Authorization', memberless.auth)
        .expect(404);
      // Withdrawn, then asked again.
      await asOwner(
        http().delete(`${org}/collection-requests/${requested.requests[0]!.id}`),
      ).expect(200);
      await asOwner(
        http().delete(`${org}/collection-requests/${requested.requests[0]!.id}`),
      ).expect(409);
      await asOwner(http().post(`${org}/collection-requests`))
        .send({ note })
        .expect(201);
      // The administrator sees it; rejecting needs a reason the company then reads.
      const adminQueue = async () =>
        (await asAdmin(http().get('/api/v1/admin/collection-requests')).expect(200))
          .body as AdminCollectionRequest[];
      const mine = (await adminQueue()).find((r) => r.organization.id === organization.id)!;
      expect(mine).toMatchObject({ note, activeAccounts: 1 });
      await http()
        .get('/api/v1/admin/collection-requests')
        .set('Authorization', owner.auth)
        .expect(403);
      await asAdmin(http().post(`/api/v1/admin/collection-requests/${mine.id}/reject`))
        .send({})
        .expect(400);
      await asAdmin(http().post(`/api/v1/admin/collection-requests/${mine.id}/reject`))
        .send({ note: 'Primero completa tus documentos fiscales.' })
        .expect(204);
      await asAdmin(http().post(`/api/v1/admin/collection-requests/${mine.id}/approve`))
        .send({})
        .expect(409);
      const rejectedView = (await asOwner(http().get(`${org}/collection-requests`)).expect(200))
        .body as OrganizationCollectionRequests;
      expect(rejectedView.requests[0]).toMatchObject({
        status: 'rejected',
        decisionNote: 'Primero completa tus documentos fiscales.',
      });
      // A new request, approved: the passengers' payments now go to the company.
      await asOwner(http().post(`${org}/collection-requests`))
        .send({ note })
        .expect(201);
      const secondRequest = (await adminQueue()).find(
        (r) => r.organization.id === organization.id,
      )!;
      await asAdmin(http().post(`/api/v1/admin/collection-requests/${secondRequest.id}/approve`))
        .send({ note: 'Bienvenidos.' })
        .expect(204);
      expect(
        (
          (await asOwner(http().get(`${org}/settlement`)).expect(200))
            .body as OrganizationSettlement
        ).paymentCollection,
      ).toBe('operator');
      expect(
        reasonOf(
          await asOwner(http().post(`${org}/collection-requests`))
            .send({ note })
            .expect(409),
        ),
      ).toBe('COLLECTION_ALREADY_OWN');

      const policy = (
        await asAdmin(http().put(`/api/v1/admin/organizations/${organization.id}/policy`))
          .send({ commissionRate: '10', refundTiers: null, paymentCollection: 'operator' })
          .expect(200)
      ).body as OrganizationSettlement;
      expect(policy).toMatchObject({ paymentCollection: 'operator', commissionRate: '10.00' });

      // It collects with its own accounts and has none yet (ADR-229): a buyer is told before
      // holding seats that nothing can be paid online, and staff see the gap.
      const available = async () =>
        (
          (
            await http()
              .get('/api/v1/payments/available-methods')
              .query({ organizationId: organization.id, currency: 'USD' })
              .expect(200)
          ).body as AvailablePaymentMethods
        ).methods;
      const gaps = async () =>
        (await asAdmin(http().get('/api/v1/admin/payment-collection-gaps')).expect(200))
          .body as PaymentCollectionGaps;
      // It collects with its own accounts: it cannot switch off or delete the last active one,
      // nor stop offering the only method it can be paid with (ADR-271).
      const companyFields = {
        bank: '0105 – Banco Mercantil',
        phone: '0412-9998877',
        document: 'J-30111222-3',
      };
      await http()
        .put(`${org}/payment-accounts/pago_movil`)
        .set('Authorization', owner.auth)
        .send({ fields: companyFields, active: false })
        .expect(409);
      await http()
        .delete(`${org}/payment-accounts/pago_movil`)
        .set('Authorization', owner.auth)
        .expect(409);
      await http()
        .put(`${org}/payment-methods/pago_movil`)
        .set('Authorization', owner.auth)
        .send({ use: false })
        .expect(409);
      // (A gap can still appear, e.g. an account deactivated by hand: simulate it.)
      await app
        .get(DatabaseService)
        .db.update(paymentAccounts)
        .set({ active: false })
        .where(eq(paymentAccounts.organizationId, organization.id));
      expect(await available()).toEqual([]);
      expect((await gaps()).operators.map((o) => o.id)).toContain(organization.id);
      await http().get('/api/v1/admin/payment-collection-gaps').expect(401);
      await http()
        .get('/api/v1/payments/available-methods')
        .query({ organizationId: 'no-es-un-uuid', currency: 'USD' })
        .expect(400);

      // Its own accounts: the owner manages them; outsiders cannot.
      const outsider = await signIn();
      await http()
        .put(`${org}/payment-accounts/pago_movil`)
        .set('Authorization', outsider.auth)
        .send({ fields: account.fields, active: true })
        .expect(404); // outsiders do not even learn the organization exists
      const companyAccount = {
        bank: '0105 – Banco Mercantil',
        phone: '0412-9998877',
        document: 'J-30111222-3',
      };
      await http()
        .put(`${org}/payment-accounts/pago_movil`)
        .set('Authorization', owner.auth)
        .send({ fields: companyAccount, active: true })
        .expect(200);
      expect(await available()).toEqual(['pago_movil']);
      expect((await gaps()).operators.map((o) => o.id)).not.toContain(organization.id);
      expect(
        (
          (await http().get(`${org}/payment-accounts`).set('Authorization', owner.auth).expect(200))
            .body as PaymentAccount[]
        ).map((a) => a.fields),
      ).toEqual([companyAccount]);

      // The passenger sees the company's account; the company verifies, not the platform.
      const rosa = await signIn();
      const own = await book(rosa.auth, ['3']);
      const ownPayment = (await pay(rosa.auth, own.id, 'pago_movil').expect(201)).body as Payment;
      expect(ownPayment.instructions[0]).toEqual({
        key: 'bank',
        label: 'Banco',
        value: '0105 – Banco Mercantil',
      });
      await report(rosa.auth, ownPayment.id, '777666555').expect(200);
      expect((await queue()).some((r) => r.payment.id === ownPayment.id)).toBe(false);
      await asAdmin(http().post(`/api/v1/admin/payments/${ownPayment.id}/confirm`))
        .send({})
        .expect(404);
      const companyQueue = (
        await http().get(`${org}/payments/review`).set('Authorization', owner.auth).expect(200)
      ).body as PaymentReview[];
      expect(companyQueue.map((r) => r.payment.id)).toEqual([ownPayment.id]);
      expect(
        (
          (
            await http()
              .post(`${org}/payments/${ownPayment.id}/confirm`)
              .set('Authorization', owner.auth)
              .send({})
              .expect(200)
          ).body as Payment
        ).status,
      ).toBe('confirmed');
      const [entry] = await db
        .select()
        .from(settlementEntries)
        .where(eq(settlementEntries.bookingId, own.id));
      expect(entry).toMatchObject({
        collectedBy: 'operator',
        // The passenger paid the company 20.00 + the 2.00 service fee (ADR-029).
        gross: '22.00',
        commission: '2.00',
        earned: '20.00',
      });

      // It now owes the commission: no payout; it pays the platform back at most what it owes.
      const owing = await balanceUsd();
      expect(Number(owing.collected) - Number(before.collected)).toBeCloseTo(22);
      expect(Number(owing.balance) - Number(before.balance)).toBeCloseTo(-2);
      const settle = (body: object) =>
        asAdmin(http().post(`/api/v1/admin/organizations/${organization.id}/payouts`)).send({
          currency: 'USD',
          method: 'pago_movil',
          reference: `COM-${run}`,
          ...body,
        });
      if (Number(owing.balance) < 0) {
        const debt = (-Number(owing.balance)).toFixed(2);
        await settle({ amount: '0.01' })
          .expect(409)
          .expect((res) => expect(res.body.error.reason).toBe('PAYOUT_EXCEEDS_BALANCE'));
        await settle({ direction: 'from_operator', amount: (Number(debt) + 1).toFixed(2) })
          .expect(409)
          .expect((res) => expect(res.body.error.reason).toBe('COLLECTION_EXCEEDS_DEBT'));
        expect(
          ((await settle({ direction: 'from_operator', amount: debt }).expect(201)).body as Payout)
            .direction,
        ).toBe('from_operator');
        expect((await balanceUsd()).balance).toBe('0.00');
      }

      // Its refunds go to its own queue, not the platform's.
      await http()
        .post(`/api/v1/me/bookings/${own.id}/cancel`)
        .set('Authorization', rosa.auth)
        .expect(200);
      const platformRefunds = (await asAdmin(http().get('/api/v1/admin/refunds')).expect(200))
        .body as RefundDuePayment[];
      expect(platformRefunds.some((r) => r.paymentId === ownPayment.id)).toBe(false);
      const companyRefunds = (
        await http().get(`${org}/refunds`).set('Authorization', owner.auth).expect(200)
      ).body as RefundDuePayment[];
      expect(companyRefunds.map((r) => r.paymentId)).toEqual([ownPayment.id]);
      await asAdmin(http().post(`/api/v1/admin/refunds/${ownPayment.id}`))
        .send({ reference: 'X1' })
        .expect(404);
      await http()
        .post(`${org}/refunds/${ownPayment.id}`)
        .set('Authorization', owner.auth)
        .send({ reference: 'DEV-001' })
        .expect(204);
    },
  );

  it(
    'lets an independent driver report paying their commission debt, for finance to confirm',
    { timeout: 30_000 },
    async () => {
      const db = app.get(DatabaseService).db;
      const admin = await signIn();
      await db.update(users).set({ platformRole: 'admin' }).where(eq(users.id, admin.user.id));
      const asAdmin = (req: request.Test) => req.set('Authorization', admin.auth);
      // This file owns the platform's accounts: pago móvil is active, USDT is not.
      await asAdmin(http().put('/api/v1/admin/payment-accounts/pago_movil'))
        .send({
          fields: { bank: '0102 – Banco de Venezuela', phone: '0414-1234567', document: 'J-1' },
          active: true,
        })
        .expect(200);

      // An independent driver of the platform's car line owes Bs. 100,00 in commissions.
      const first = await asAdmin(http().post('/api/v1/admin/independent-lines')).send({
        type: 'taxi_line',
        legalName: `VTP Taxis ${run}`,
        tradeName: 'VTP',
        rif: `J-${randomInt(10_000_000, 99_999_999)}-${randomInt(0, 9)}`,
      });
      const line: Organization =
        first.status === 201
          ? (first.body as OrganizationMembershipSummary).organization
          : (
              (await asAdmin(http().get('/api/v1/admin/independent-lines')).expect(200))
                .body as IndependentLine[]
            ).find((l) => l.organization.type === 'taxi_line')!.organization;
      const driver = await signIn();
      await db
        .insert(memberships)
        .values({ organizationId: line.id, userId: driver.user.id, role: 'driver' });
      const [car] = await db
        .insert(vehicles)
        .values({
          organizationId: line.id,
          plate: `DE${randomInt(100, 999)}DA`,
          mode: 'car',
          ownerUserId: driver.user.id,
        })
        .returning({ id: vehicles.id });
      const stop = async (name: string) =>
        (
          await asAdmin(http().post('/api/v1/admin/stops'))
            .send({ kind: 'stop', name: `${name} ${run}`, city: `${name} ${run}`, state: 'Lara' })
            .expect(201)
        ).body as Stop;
      const [a, b] = [await stop('Deuda A'), await stop('Deuda B')];
      const zone = (
        await asAdmin(http().post('/api/v1/admin/zones'))
          .send({ name: `Deuda ${run}`, slug: `deuda-${run}`, status: 'active' })
          .expect(201)
      ).body as { id: string };
      const [ride] = await db
        .insert(taxiRides)
        .values({
          passengerUserId: admin.user.id,
          kind: 'stretch',
          fromStopId: a.id,
          toStopId: b.id,
          zoneId: zone.id,
          mode: 'car',
          address: 'Calle 5',
          passengers: 1,
          status: 'completed',
          expiresAt: new Date(),
          organizationId: line.id,
          driverUserId: driver.user.id,
          vehicleId: car!.id,
          fareAmount: '1000.00',
          fareCurrency: 'VES',
          completedAt: new Date(),
        })
        .returning();
      await db.transaction((tx) =>
        recordRideCommission(
          tx,
          {
            id: ride!.id,
            organizationId: line.id,
            passengers: 1,
            fareAmount: '1000.00',
            fareCurrency: 'VES',
          },
          '10.00',
        ),
      );
      const debts = async () =>
        (await http().get('/api/v1/me/debts').set('Authorization', driver.auth).expect(200))
          .body as DriverDebt[];
      expect(await debts()).toEqual([
        {
          organization: { id: line.id, name: expect.any(String) },
          currency: 'VES',
          amount: '100.00',
          accounts: [
            { method: 'pago_movil', fields: expect.objectContaining({ phone: '0414-1234567' }) },
          ],
          report: null,
        },
      ]);

      // --- They report it: never above the debt, only to an account of the platform, one at a time.
      const report = (amount: string, method = 'pago_movil') =>
        http()
          .post('/api/v1/me/debt-payments')
          .set('Authorization', driver.auth)
          .send({
            organizationId: line.id,
            currency: 'VES',
            amount,
            method,
            reference: `OP-${run}`,
          });
      expect(reason(await report('100.01').expect(409))).toBe('COLLECTION_EXCEEDS_DEBT');
      expect(reason(await report('50.00', 'usdt').expect(409))).toBe('PAYMENT_METHOD_UNAVAILABLE');
      await http()
        .post('/api/v1/me/debt-payments')
        .set('Authorization', admin.auth)
        .send({
          organizationId: line.id,
          currency: 'VES',
          amount: '1.00',
          method: 'pago_movil',
          reference: 'X12',
        })
        .expect(409); // admins owe nothing to the line
      expect(((await report('60.00').expect(200)).body as DriverDebt[])[0]!.report).toMatchObject({
        status: 'reported',
        amount: '60.00',
      });
      expect(reason(await report('40.00').expect(409))).toBe('DEBT_REPORT_PENDING');

      // --- Finance sees it with what is owed now; a rejection needs a reason.
      const queue = async () =>
        (
          (await asAdmin(http().get('/api/v1/admin/driver-debt-reports')).expect(200))
            .body as DriverDebtReportForReview[]
        ).filter((r) => r.driver.id === driver.user.id);
      const [waiting] = await queue();
      expect(waiting).toMatchObject({ owed: '100.00', amount: '60.00', line: expect.any(String) });
      await http()
        .get('/api/v1/admin/driver-debt-reports')
        .set('Authorization', driver.auth)
        .expect(403);
      // The driver attaches the proof of the transfer (ADR-162): checked by content, theirs only,
      // seen by finance, and no longer once the payment was decided.
      const receiptUrl = `/api/v1/me/debt-payments/${waiting!.id}/receipt`;
      const proof = Buffer.concat([
        Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
        Buffer.from('comprobante'),
      ]);
      await http().get(receiptUrl).set('Authorization', driver.auth).expect(404);
      await http()
        .put(receiptUrl)
        .set('Authorization', driver.auth)
        .attach('file', Buffer.from('no es un comprobante'), 'x.png')
        .expect(400);
      await http()
        .put(receiptUrl)
        .set('Authorization', admin.auth)
        .attach('file', proof, 'x.png')
        .expect(404);
      const attached = (
        await http()
          .put(receiptUrl)
          .set('Authorization', driver.auth)
          .attach('file', proof, 'comprobante.png')
          .expect(200)
      ).body as DriverDebtReport;
      expect(attached.hasReceipt).toBe(true);
      expect((await queue())[0]!.hasReceipt).toBe(true);
      const shown = await http().get(receiptUrl).set('Authorization', driver.auth).expect(200);
      expect(shown.headers['content-type']).toContain('image/png');
      await asAdmin(http().get(`/api/v1/admin/driver-debt-reports/${waiting!.id}/receipt`)).expect(
        200,
      );
      await http()
        .get(`/api/v1/admin/driver-debt-reports/${waiting!.id}/receipt`)
        .set('Authorization', driver.auth)
        .expect(403);
      await asAdmin(http().post(`/api/v1/admin/driver-debt-reports/${waiting!.id}/reject`))
        .send({})
        .expect(400);
      await asAdmin(http().post(`/api/v1/admin/driver-debt-reports/${waiting!.id}/reject`))
        .send({ reason: 'No llegó ese pago móvil' })
        .expect(200);
      expect(
        reason(
          await http()
            .put(receiptUrl)
            .set('Authorization', driver.auth)
            .attach('file', proof, 'otra.png')
            .expect(409),
        ),
      ).toBe('DEBT_REPORT_NOT_WAITING');
      expect((await debts())[0]!.report).toMatchObject({
        status: 'rejected',
        rejectionReason: 'No llegó ese pago móvil',
      });

      // --- The right one is confirmed: recorded as their payment, the debt is gone.
      await report('100.00').expect(200);
      const [again] = await queue();
      const confirmed = (
        await asAdmin(http().post(`/api/v1/admin/driver-debt-reports/${again!.id}/confirm`)).expect(
          200,
        )
      ).body as DriverDebtReport;
      expect(confirmed.status).toBe('confirmed');
      expect(await debts()).toEqual([]);

      // The confirmed payment is the driver's receipt; the rejected one is not (ADR-143).
      const receipts = (
        await http().get('/api/v1/me/debt-receipts').set('Authorization', driver.auth).expect(200)
      ).body as DriverDebtReceipt[];
      expect(receipts).toHaveLength(1);
      expect(receipts[0]).toMatchObject({
        id: again!.id,
        code: `RC-${again!.id.slice(0, 8).toUpperCase()}`,
        amount: '100.00',
      });
      expect(
        reason(
          await asAdmin(
            http().post(`/api/v1/admin/driver-debt-reports/${again!.id}/confirm`),
          ).expect(409),
        ),
      ).toBe('RELOAD_AND_RETRY');
      await app.get(NotificationsService).settled();
      const told = await db
        .select({ kind: notifications.kind })
        .from(notifications)
        .where(and(eq(notifications.userId, driver.user.id), eq(notifications.channel, 'email')));
      expect(told.filter((n) => n.kind === 'debt_payment')).toHaveLength(2);
    },
  );
});
