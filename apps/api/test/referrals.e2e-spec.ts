import { randomInt, randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import {
  presetLayout,
  type AuthResponse,
  type Booking,
  type OrganizationMembershipSummary,
  type OtpChallengeResponse,
  type ReferralSummary,
  type Payment,
  type Route,
  type SeatLayout,
  type Stop,
} from '@vtp/shared-types';
import { eq } from 'drizzle-orm';
import request from 'supertest';
import { DatabaseService } from '../src/database/database.service.js';
import { setOfficialRate } from './support/official-rate.js';
import { bookings } from '../src/modules/bookings/bookings.schema.js';
import { platformSettings } from '../src/modules/settlements/settlements.schema.js';
import { users } from '../src/modules/identity/identity.schema.js';
import type { OtpMessage, OtpSender } from '../src/modules/identity/otp/otp-sender.js';
import { addDays, todayInVenezuela } from '../src/modules/network/departures.js';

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

describe.runIf(expectDatabase)('Referrals (e2e)', () => {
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
    await setOfficialRate(app);
  });

  afterAll(async () => {
    await app?.close();
  });

  const signIn = async (email = `pay-e2e-${randomUUID()}@example.com`) => {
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

  const passenger = (seatNumber: string, n = randomInt(10_000_000, 30_000_000)) => ({
    seatNumber,
    firstName: 'Ana',
    lastName: `Viajera ${run}`,
    documentType: 'V',
    documentNumber: `${n}`,
  });

  const adminSwitch = async (enabled: boolean) => {
    const admin = await signIn();
    const db = app.get(DatabaseService).db;
    await db.update(users).set({ platformRole: 'admin' }).where(eq(users.id, admin.user.id));
    await http()
      .put('/api/v1/admin/referrals')
      .set('Authorization', admin.auth)
      .send({ enabled })
      .expect(200);
  };

  it('is off until an administrator turns it on, and only finance staff can switch it', async () => {
    const db = app.get(DatabaseService).db;
    await db
      .update(platformSettings)
      .set({ referralsEnabled: false })
      .where(eq(platformSettings.id, 1));
    const ana = await signIn();
    const summary = await http()
      .get('/api/v1/me/referrals')
      .set('Authorization', ana.auth)
      .expect(200);
    expect(summary.body).toMatchObject({ enabled: false, code: '' });
    const apply = await http()
      .post('/api/v1/me/referrals/apply')
      .set('Authorization', ana.auth)
      .send({ code: 'ABCDEFG' })
      .expect(409);
    expect(apply.body.error.reason).toBe('REFERRALS_DISABLED');

    // Nobody without the finance permission can read or change the switch.
    await http().get('/api/v1/admin/referrals').set('Authorization', ana.auth).expect(403);
    await http()
      .put('/api/v1/admin/referrals')
      .set('Authorization', ana.auth)
      .send({ enabled: true })
      .expect(403);
    const reviewer = await signIn();
    await db.update(users).set({ platformRole: 'reviewer' }).where(eq(users.id, reviewer.user.id));
    await http()
      .put('/api/v1/admin/referrals')
      .set('Authorization', reviewer.auth)
      .send({ enabled: true })
      .expect(403);
    await http().put('/api/v1/admin/referrals').send({ enabled: true }).expect(401);

    const admin = await signIn();
    await db.update(users).set({ platformRole: 'admin' }).where(eq(users.id, admin.user.id));
    await http()
      .put('/api/v1/admin/referrals')
      .set('Authorization', admin.auth)
      .send({ enabled: 'yes' })
      .expect(400);
    const on = await http()
      .put('/api/v1/admin/referrals')
      .set('Authorization', admin.auth)
      .send({ enabled: true })
      .expect(200);
    expect(on.body.enabled).toBe(true);
    const mine = await http()
      .get('/api/v1/me/referrals')
      .set('Authorization', ana.auth)
      .expect(200);
    expect(mine.body.enabled).toBe(true);
    expect(mine.body.code).toHaveLength(7);
    await adminSwitch(false);
    await http().get('/api/v1/me/referrals').set('Authorization', ana.auth).expect(200);
    await adminSwitch(true);
  });

  it(
    'waives the service fee for an invited friend and for the inviter once the friend pays',
    { timeout: 30_000 },
    async () => {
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
            legalName: `Referidos ${run}`,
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
      let seat = 0;
      const book = async (auth: string) =>
        (
          await http()
            .post('/api/v1/bookings')
            .set('Authorization', auth)
            .send({
              scheduleId,
              serviceDate: date,
              fromStopId: caracas.id,
              toStopId: maracaibo.id,
              passengers: [passenger(`${++seat}`)],
            })
            .expect(201)
        ).body as Booking;
      const payInFull = async (auth: string, booking: Booking) => {
        const payment = (
          await http()
            .post(`/api/v1/me/bookings/${booking.id}/payments`)
            .set('Authorization', auth)
            .send({ method: 'usdt' })
            .expect(201)
        ).body as Payment;
        return (
          await http()
            .post(`/api/v1/me/payments/${payment.id}/simulate`)
            .set('Authorization', auth)
            .send({})
            .expect(200)
        ).body as Booking;
      };
      const summary = async (auth: string) =>
        (await http().get('/api/v1/me/referrals').set('Authorization', auth).expect(200))
          .body as ReferralSummary;
      const apply = (auth: string, code: string) =>
        http().post('/api/v1/me/referrals/apply').set('Authorization', auth).send({ code });

      // --- Everyone gets a stable code.
      const ana = await signIn();
      const first = await summary(ana.auth);
      expect(first.code).toMatch(/^[A-HJ-NP-Z2-9]{7}$/);
      expect(first).toMatchObject({ referredBy: false, canApplyCode: true, availableCredits: 0 });
      expect((await summary(ana.auth)).code).toBe(first.code);

      // --- Rules for entering a code.
      const bob = await signIn();
      const reason = (res: request.Response) =>
        (res.body as { error: { reason?: string } }).error.reason;
      expect(reason(await apply(bob.auth, 'ZZZZZZZ').expect(409))).toBe('REFERRAL_CODE_UNKNOWN');
      expect(reason(await apply(bob.auth, 'abc').expect(409))).toBe('REFERRAL_CODE_UNKNOWN');
      expect(reason(await apply(ana.auth, first.code).expect(409))).toBe('REFERRAL_OWN_CODE');
      // Typed with spaces, dashes and lower case, as people do.
      const typed = `${first.code.slice(0, 3)}-${first.code.slice(3)}`.toLowerCase();
      const joined = (await apply(bob.auth, ` ${typed} `).expect(201)).body as ReferralSummary;
      expect(joined).toMatchObject({ referredBy: true, canApplyCode: false, availableCredits: 1 });
      expect(reason(await apply(bob.auth, first.code).expect(409))).toBe(
        'REFERRAL_ALREADY_APPLIED',
      );

      // --- The invited friend's first booking has no service fee.
      const bobBooking = await book(bob.auth);
      expect(bobBooking).toMatchObject({
        fares: '20.00',
        serviceFee: { amount: '0.00', rate: '0.00' },
        total: { amount: '20.00' },
      });
      expect((await summary(bob.auth)).availableCredits).toBe(0);
      // A hold that expires gives the waiver back.
      await db.update(bookings).set({ status: 'expired' }).where(eq(bookings.id, bobBooking.id));
      expect((await summary(bob.auth)).availableCredits).toBe(1);
      const bobAgain = await book(bob.auth);
      expect(bobAgain.serviceFee).toMatchObject({ amount: '0.00' });
      // The inviter has nothing until the friend pays.
      expect(await summary(ana.auth)).toMatchObject({
        invited: 1,
        rewarded: 0,
        availableCredits: 0,
      });

      // --- Paying earns the inviter one waiver, once.
      const paid = await payInFull(bob.auth, bobAgain);
      expect(paid.status).toBe('confirmed');
      expect(await summary(ana.auth)).toMatchObject({
        invited: 1,
        rewarded: 1,
        availableCredits: 1,
      });
      const bobNext = await book(bob.auth);
      // Bob's waiver was spent: this one pays the 15 % fee again.
      expect(bobNext.serviceFee).toMatchObject({ amount: '3.00', rate: '15.00' });
      await payInFull(bob.auth, bobNext);
      expect((await summary(ana.auth)).availableCredits).toBe(1);

      // The inviter's next booking is free of the fee; the one after is not.
      const anaFree = await book(ana.auth);
      expect(anaFree.serviceFee).toMatchObject({ amount: '0.00', rate: '0.00' });
      const anaFull = await book(ana.auth);
      expect(anaFull.serviceFee).toMatchObject({ amount: '3.00', rate: '15.00' });

      // --- A code only works before the first paid booking.
      await payInFull(ana.auth, anaFree);
      const cy = await signIn();
      const cyCode = (await summary(cy.auth)).code;
      expect(reason(await apply(ana.auth, cyCode).expect(409))).toBe('REFERRAL_NOT_NEW');
    },
  );
});
