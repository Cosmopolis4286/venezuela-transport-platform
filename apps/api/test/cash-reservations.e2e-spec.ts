import { randomInt, randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import {
  todayInVenezuela,
  type AuthResponse,
  type Booking,
  type OrganizationMembershipSummary,
  type OtpChallengeResponse,
  type Route,
  type Stop,
  type TicketValidation,
  type TripClosure,
} from '@vtp/shared-types';
import { eq, sql } from 'drizzle-orm';
import request from 'supertest';
import { DatabaseService } from '../src/database/database.service.js';
import { setOfficialRate } from './support/official-rate.js';
import { cashSales } from '../src/modules/cash-sales/cash-sales.schema.js';
import {
  bookingPassengers,
  bookings,
  trips as tripRows,
} from '../src/modules/bookings/bookings.schema.js';
import { users } from '../src/modules/identity/identity.schema.js';
import { settlementEntries } from '../src/modules/settlements/settlements.schema.js';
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

describe.runIf(expectDatabase)('Cash reservations (e2e)', () => {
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

  const signIn = async (email = `cash-e2e-${randomUUID()}@example.com`) => {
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
    'reserves without paying, limits open ones, charges the operator when the driver validates',
    { timeout: 90_000 },
    async () => {
      const db = app.get(DatabaseService).db;
      const staff = async (role: 'admin' | 'reviewer') => {
        const user = await signIn();
        await db.update(users).set({ platformRole: role }).where(eq(users.id, user.user.id));
        return user;
      };
      const reviewer = await staff('reviewer');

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
            legalName: `Cancelaciones ${run}`,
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
      await setOfficialRate(app);
      const reserve = (booking: Booking, auth = passenger.auth) =>
        http().post(`/api/v1/me/bookings/${booking.id}/pay-on-boarding`).set('Authorization', auth);
      const cancel = (booking: Booking) =>
        http()
          .post(`/api/v1/me/bookings/${booking.id}/cancel`)
          .set('Authorization', passenger.auth);
      const mine = async (booking: Booking) =>
        (
          await http()
            .get(`/api/v1/me/bookings/${booking.id}`)
            .set('Authorization', passenger.auth)
            .expect(200)
        ).body as Booking;
      const earningsOf = (bookingId: string) =>
        db.select().from(settlementEntries).where(eq(settlementEntries.bookingId, bookingId));
      const departsIn = (booking: Booking, interval: string) =>
        db
          .update(bookings)
          .set({
            departsAt: sql`now() + ${interval}::interval`,
            arrivesAt: sql`now() + ${interval}::interval + interval '5 hours'`,
          })
          .where(eq(bookings.id, booking.id));

      // --- Holding seats and letting them expire again and again is refused (ADR-228).
      const churner = await signIn();
      const holdFor = (auth: string) =>
        http()
          .post('/api/v1/bookings')
          .set('Authorization', auth)
          .send({
            scheduleId: scheduled.schedules[0]!.id,
            serviceDate: date,
            fromStopId: valencia.id,
            toStopId: merida.id,
            passengers: [
              {
                seatNumber: '9',
                firstName: 'Rosa',
                lastName: `Retenedora ${run}`,
                documentType: 'V',
                documentNumber: `${randomInt(10_000_000, 30_000_000)}`,
              },
            ],
          });
      for (let i = 0; i < 6; i++) {
        const held = (await holdFor(churner.auth).expect(201)).body as Booking;
        await http()
          .post(`/api/v1/me/bookings/${held.id}/cancel`)
          .set('Authorization', churner.auth)
          .expect(200);
        await db.update(bookings).set({ status: 'expired' }).where(eq(bookings.id, held.id));
      }
      await holdFor(churner.auth)
        .expect(409)
        .expect((res) => expect(res.body.error.reason).toBe('HOLD_COOLDOWN'));
      const admin = await staff('admin');
      const abuse = (
        await http()
          .get('/api/v1/admin/accounts/abuse')
          .set('Authorization', admin.auth)
          .expect(200)
      ).body as { userId: string; kind: string; count: number }[];
      expect(abuse).toContainEqual(
        expect.objectContaining({ userId: churner.user.id, kind: 'hold_churn', count: 6 }),
      );
      // Guests cannot farm referral waivers. (A signed-in user flagged as guest: opening real guest
      // sessions here would eat the per-IP allowance that other test files share.)
      const guest = await signIn();
      await db.update(users).set({ guest: true }).where(eq(users.id, guest.user.id));
      await http()
        .post('/api/v1/me/referrals/apply')
        .set('Authorization', guest.auth)
        .send({ code: 'ABCDEFGH' })
        .expect(409)
        .expect((res) => expect(res.body.error.reason).toBe('ACCOUNT_REQUIRED'));

      // --- Progressive verification (ADR-225): a new passenger needs a verified phone first.
      const eligibility = () =>
        http().get('/api/v1/me/cash-reservation').set('Authorization', passenger.auth).expect(200);
      expect((await eligibility()).body).toMatchObject({
        tier: 'new',
        phoneVerified: false,
        maxSeats: 2,
        blockedBy: 'CASH_NEEDS_VERIFIED_PHONE',
      });
      const early = await book(['1']);
      await reserve(early)
        .expect(409)
        .expect((res) => expect(res.body.error.reason).toBe('CASH_NEEDS_VERIFIED_PHONE'));
      await db
        .update(users)
        .set({ phone: `+58412${randomInt(1_000_000, 9_999_999)}`, phoneVerifiedAt: new Date() })
        .where(eq(users.id, passenger.user.id));
      expect((await eligibility()).body).toMatchObject({ phoneVerified: true, blockedBy: null });
      await cancel(early).expect(200);
      // Three seats are too many for a first cash reservation; they pay those in advance.
      const group = await book(['1', '2', '3']);
      await reserve(group)
        .expect(409)
        .expect((res) => expect(res.body.error.reason).toBe('CASH_RESERVATION_TOO_MANY_SEATS'));
      await cancel(group).expect(200);

      // --- Reserving keeps the seat and a ticket, but nothing is earned until the driver collects.
      const first = await book(['1']);
      const reserved = (await reserve(first).expect(200)).body as Booking;
      expect(reserved).toMatchObject({ status: 'confirmed', payOnBoarding: { collected: false } });
      expect(reserved.passengers[0]!.ticket).not.toBeNull();
      expect(await earningsOf(first.id)).toHaveLength(0);
      await reserve(first).expect(409); // no longer waiting for payment

      // --- At most two open at once.
      const second = await book(['2']);
      await reserve(second).expect(200);
      const third = await book(['3']);
      await reserve(third)
        .expect(409)
        .expect((res) => expect(res.body.error.reason).toBe('CASH_RESERVATION_LIMIT'));

      // --- Too close to the departure: pay in advance.
      await departsIn(third, '90 minutes');
      await cancel(second).expect(200); // frees a place under the limit
      await reserve(third)
        .expect(409)
        .expect((res) => expect(res.body.error.reason).toBe('CASH_RESERVATION_TOO_LATE'));
      await departsIn(third, '1 day');

      // --- Cancelling an unpaid reservation frees the seat and moves no money.
      await cancel(second).expect(409); // already cancelled
      expect(await earningsOf(second.id)).toHaveLength(0);

      // --- The driver validates the ticket: cash is due, once, and the operator earns it.
      const ticket = reserved.passengers[0]!.ticket!;
      await departsIn(first, '30 minutes');
      const validation = (
        await http()
          .post(`${org}/tickets/validate`)
          .set('Authorization', owner.auth)
          .send({ qr: ticket.qr })
          .expect(200)
      ).body as TicketValidation;
      expect(validation).toMatchObject({
        result: 'boarded',
        cashDue: { amount: first.total.amount, currency: first.total.currency },
      });
      const entries = await earningsOf(first.id);
      expect(entries).toHaveLength(1);
      expect(entries[0]).toMatchObject({ collectedBy: 'operator', kind: 'booking' });
      expect(await mine(first)).toMatchObject({ payOnBoarding: { collected: true } });
      const again = (
        await http()
          .post(`${org}/tickets/validate`)
          .set('Authorization', owner.auth)
          .send({ qr: ticket.qr })
          .expect(200)
      ).body as TicketValidation;
      expect(again).toMatchObject({ result: 'already_boarded', cashDue: null });
      expect(await earningsOf(first.id)).toHaveLength(1);

      // --- Closing the trip (ADR-186): the driver declares the cash; the API compares it.
      const tripId = (await mine(first)).trip.id;
      const closeTrip = (body: object) =>
        http().post(`${org}/trips/${tripId}/close`).set('Authorization', owner.auth).send(body);
      await closeTrip({ declaredCash: [] })
        .expect(409)
        .expect((res) => expect(res.body.error.reason).toBe('TRIP_NOT_DEPARTED'));
      await db
        .update(tripRows)
        .set({ departedAt: sql`now()` })
        .where(eq(tripRows.id, tripId));
      await closeTrip({ declaredCash: [{ currency: 'USD', amount: 'x' }] }).expect(400);
      // A cash sale made while running this trip is tied to it (ADR-190) and counts as expected.
      await db.update(tripRows).set({ driverUserId: owner.user.id }).where(eq(tripRows.id, tripId));
      const sale = (
        await http()
          .post(`${org}/cash-sales`)
          .set('Authorization', owner.auth)
          .send({
            routeId: route.id,
            fromStopId: valencia.id,
            toStopId: merida.id,
            passengers: 2,
            clientId: randomUUID(),
          })
          .expect(201)
      ).body as { id: string };
      const saleInput = {
        routeId: route.id,
        fromStopId: valencia.id,
        toStopId: merida.id,
        passengers: 2,
      };
      // A network retry with the same client ID returns the original sale; changing its
      // contents with that ID is rejected instead of silently hiding a second sale.
      const saleClientId = (await db.select().from(cashSales).where(eq(cashSales.id, sale.id)))[0]!
        .clientId!;
      const replay = await http()
        .post(`${org}/cash-sales`)
        .set('Authorization', owner.auth)
        .send({ ...saleInput, clientId: saleClientId })
        .expect(201);
      expect(replay.body.id).toBe(sale.id);
      await http()
        .post(`${org}/cash-sales`)
        .set('Authorization', owner.auth)
        .send({ ...saleInput, passengers: 3, clientId: saleClientId })
        .expect(409);
      const [saleRow] = await db.select().from(cashSales).where(eq(cashSales.id, sale.id));
      expect(saleRow!.tripId).toBe(tripId);
      // The sale is valued with the BCV rate of the day it was recorded (ADR-194).
      expect(saleRow!.vesPerUsd).not.toBeNull();
      // The vehicle reached its destination; now the cash close can be finalized.
      await db
        .update(tripRows)
        .set({ arrivedAt: sql`now()` })
        .where(eq(tripRows.id, tripId));
      const cashEntry = (await earningsOf(first.id))[0];
      expect(cashEntry).toMatchObject({ paymentMethod: 'cash' });
      expect(cashEntry!.vesPerUsd).not.toBeNull();
      const expectedTotal = (Number(first.total.amount) + 50).toFixed(2);
      const shortBy = (Number(expectedTotal) - 5).toFixed(2);
      const closure = (
        await closeTrip({
          declaredCash: [{ currency: first.total.currency, amount: shortBy }],
        }).expect(200)
      ).body as TripClosure;
      expect(closure).toMatchObject({
        status: 'review',
        manifest: { passengers: 1, boarded: 1, noShow: 0 },
        expectedCash: [{ currency: first.total.currency, amount: expectedTotal }],
        declaredCash: [{ currency: first.total.currency, amount: shortBy }],
      });
      expect(closure.discrepancies).toContainEqual(
        expect.objectContaining({ kind: 'cash_short', amount: '5.00' }),
      );
      // A retry after a lost answer cannot close it twice.
      await closeTrip({ declaredCash: [] })
        .expect(409)
        .expect((res) => expect(res.body.error.reason).toBe('TRIP_ALREADY_CLOSED'));
      const listed = (
        await http().get(`${org}/trip-closures`).set('Authorization', owner.auth).expect(200)
      ).body as TripClosure[];
      expect(listed.map((c) => c.id)).toContain(closure.id);
      const reviewed = (
        await http()
          .post(`${org}/trip-closures/${closure.id}/review`)
          .set('Authorization', owner.auth)
          .send({ notes: 'El conductor entregó la diferencia' })
          .expect(200)
      ).body as TripClosure;
      expect(reviewed).toMatchObject({ status: 'reviewed', reviewNotes: expect.any(String) });
      await http()
        .post(`${org}/trip-closures/${closure.id}/review`)
        .set('Authorization', owner.auth)
        .send({ notes: 'otra vez' })
        .expect(409);
      await db.update(tripRows).set({ departedAt: null }).where(eq(tripRows.id, tripId));

      // --- If recording the cash fails, the passenger is not left boarded without it (ADR-182):
      // scanning again retries both and records the earning once.
      const flaky = await book(['4']);
      const flakyTicket = ((await reserve(flaky).expect(200)).body as Booking).passengers[0]!
        .ticket!;
      await departsIn(flaky, '30 minutes');
      await db.execute(sql`drop function if exists public.vtp_test_fail_entries() cascade`);
      await db.execute(sql`
        create function public.vtp_test_fail_entries() returns trigger language plpgsql as
        $$ begin raise exception 'simulated ledger failure'; end $$`);
      // Only for this booking: other test files write entries at the same time in the same database.
      await db.execute(sql`
        create trigger vtp_test_fail_entries before insert on settlement_entries
        for each row when (new.booking_id = ${sql.raw(`'${flaky.id}'::uuid`)})
        execute function public.vtp_test_fail_entries()`);
      try {
        await http()
          .post(`${org}/tickets/validate`)
          .set('Authorization', owner.auth)
          .send({ qr: flakyTicket.qr })
          .expect(500);
      } finally {
        await db.execute(sql`drop function public.vtp_test_fail_entries() cascade`);
      }
      const [stillOut] = await db
        .select({ boardedAt: bookingPassengers.boardedAt })
        .from(bookingPassengers)
        .where(eq(bookingPassengers.bookingId, flaky.id));
      expect(stillOut!.boardedAt).toBeNull();
      expect(await earningsOf(flaky.id)).toHaveLength(0);
      const retried = (
        await http()
          .post(`${org}/tickets/validate`)
          .set('Authorization', owner.auth)
          .send({ qr: flakyTicket.qr })
          .expect(200)
      ).body as TicketValidation;
      expect(retried).toMatchObject({ result: 'boarded', cashDue: { amount: flaky.total.amount } });
      expect(await earningsOf(flaky.id)).toHaveLength(1);

      // --- Two reservations that departed unboarded block more of them.
      const missedA = await book(['6']);
      await reserve(missedA).expect(200);
      const missedB = await book(['7']);
      await reserve(missedB).expect(200);
      await departsIn(missedA, '-10 hours');
      await departsIn(missedB, '-9 hours');
      const blocked = await book(['8']);
      await reserve(blocked)
        .expect(409)
        .expect((res) => expect(res.body.error.reason).toBe('CASH_RESERVATION_BLOCKED'));
      expect((await mine(blocked)).status).toBe('held'); // still payable in advance
    },
  );
});
