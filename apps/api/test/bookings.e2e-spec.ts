import { randomInt, randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import {
  withServiceFee,
  presetLayout,
  type AuthResponse,
  type Booking,
  type Departure,
  type OrganizationMembershipSummary,
  type OtpChallengeResponse,
  type ReceivedInvitation,
  type Route,
  type SeatLayout,
  type SeatPickResult,
  type Stop,
  type TripAvailability,
  type TripManifest,
  type WalkIn,
  type TripSummary,
} from '@vtp/shared-types';
import { and, eq, inArray, sql } from 'drizzle-orm';
import request from 'supertest';
import { DatabaseService } from '../src/database/database.service.js';
import {
  bookingPassengers,
  bookings,
  seatPicks,
  tripStopArrivals,
  trips as tripRows,
} from '../src/modules/bookings/bookings.schema.js';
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

describe.runIf(expectDatabase)('Bookings (e2e)', () => {
  let app: NestExpressApplication;
  const otp = new CapturingOtpSender();
  const http = () => request(app.getHttpServer());
  const run = randomUUID().slice(0, 8);

  /** Opens a server-sent events stream and lets the test wait for the next event kind. */
  const openStream = async (path: string, auth: string) => {
    const base = `http://127.0.0.1:${(app.getHttpServer().address() as { port: number }).port}`;
    const controller = new AbortController();
    const response = await fetch(`${base}/api/v1${path}`, {
      headers: { Authorization: auth, Accept: 'text/event-stream' },
      signal: controller.signal,
    });
    const kinds: string[] = [];
    let waiting = null as (() => void) | null;
    let cursor = 0;
    void (async () => {
      const reader = response.body!.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      try {
        for (;;) {
          const { value, done } = await reader.read();
          if (done) return;
          buffer += decoder.decode(value, { stream: true });
          for (let end = buffer.indexOf('\n\n'); end >= 0; end = buffer.indexOf('\n\n')) {
            const block = buffer.slice(0, end);
            buffer = buffer.slice(end + 2);
            const data = block.split('\n').find((line) => line.startsWith('data:'));
            if (data) kinds.push((JSON.parse(data.slice(5)) as { kind: string }).kind);
            waiting?.();
          }
        }
      } catch {
        // Closed by the test.
      }
    })();
    return {
      status: response.status,
      contentType: response.headers.get('content-type'),
      /** Waits for the next event of this kind, counting from the last one waited for. */
      next: async (kind: string, ms = 5000) => {
        const deadline = Date.now() + ms;
        for (;;) {
          const at = kinds.indexOf(kind, cursor);
          if (at >= 0) {
            cursor = at + 1;
            return;
          }
          if (Date.now() > deadline)
            throw new Error(`No "${kind}" event; got ${kinds.slice(cursor)}`);
          await new Promise<void>((resolve) => {
            waiting = resolve;
            setTimeout(resolve, 100);
          });
        }
      },
      seen: () => [...kinds],
      close: () => controller.abort(),
    };
  };

  beforeAll(async () => {
    process.env.AUTH_RATE_LIMIT_MAX = '1000';
    process.env.RATE_LIMIT_MAX = '10000';
    process.env.OTP_RESEND_SECONDS = '0';
    process.env.OTP_MAX_PER_HOUR = '100';
    // The carrier confirms each departure before it can be booked (ADR-208).
    process.env.DEPARTURE_CONFIRMATION_REQUIRED = 'true';
    const { AppModule } = await import('../src/app.module.js');
    const { configureApp } = await import('../src/app.setup.js');
    const { OTP_SENDER } = await import('../src/modules/identity/otp/otp-sender.js');
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(OTP_SENDER)
      .useValue(otp)
      .compile();
    app = moduleRef.createNestApplication<NestExpressApplication>();
    configureApp(app);
    await app.listen(0, '127.0.0.1');
  });

  afterAll(async () => {
    delete process.env.DEPARTURE_CONFIRMATION_REQUIRED;
    await app?.close();
  });

  const signIn = async (email = `book-e2e-${randomUUID()}@example.com`) => {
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

  it(
    'holds seats, prevents double booking, expires and cancels holds, and lists passengers',
    { timeout: 30_000 },
    async () => {
      // --- Setup: an approved bus company with a published overnight route on a sleeper map.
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
      const [caracas, valencia, maracaibo] = [
        await stop('Caracas'),
        await stop('Valencia'),
        await stop('Maracaibo'),
      ];
      const owner = await signIn();
      const { organization } = (
        await http()
          .post('/api/v1/organizations')
          .set('Authorization', owner.auth)
          .send({
            type: 'bus_company',
            legalName: `Reservas ${run}`,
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
              { stopId: valencia.id, minutesFromOrigin: 150 },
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
      const pendingAvailability = (
        await http()
          .get('/api/v1/trips/availability')
          .query({ scheduleId, serviceDate: date, from: caracas.id, to: maracaibo.id })
          .expect(200)
      ).body as TripAvailability;
      expect(pendingAvailability.bookable).toBe(false);
      // A published timetable is only a proposal until the carrier assigns its unit and driver
      // and explicitly confirms this service date.
      const bus = (
        await http()
          .post(`${org}/vehicles`)
          .set('Authorization', owner.auth)
          .send({ plate: `BK${run.slice(0, 6).toUpperCase()}`, seatLayoutId: layout.id })
          .expect(201)
      ).body as { id: string };
      await http()
        .put(`${org}/vehicles/${bus.id}/documents/insurance`)
        .set('Authorization', owner.auth)
        .send({ number: `RCV-${run}`, expiresOn: addDays(today, 30) })
        .expect(200);
      await http()
        .put(`${org}/dispatch/assignment`)
        .set('Authorization', owner.auth)
        .send({ scheduleId, serviceDate: date, vehicleId: bus.id, driverUserId: owner.user.id })
        .expect(200);
      await http()
        .post(`${org}/dispatch/confirm`)
        .set('Authorization', owner.auth)
        .send({ scheduleId, serviceDate: date })
        .expect(200);

      // --- Public availability.
      const availability = (query: object) => http().get('/api/v1/trips/availability').query(query);
      const trip = { scheduleId, serviceDate: date, from: caracas.id, to: maracaibo.id };
      const before = (await availability(trip).expect(200)).body as TripAvailability;
      expect(before).toMatchObject({
        capacity: 30,
        takenSeats: [],
        fare: { amount: '20.00', currency: 'USD' },
        bookable: true,
        departsAt: `${date}T23:00:00-04:00`,
        arrivesAt: `${addDays(date, 1)}T09:30:00-04:00`,
      });
      expect(before.layout?.seats).toHaveLength(30);
      // What cancelling returns is known before booking (the operator's tiers, ADR-384).
      expect(before.refundPolicy?.length).toBeGreaterThan(0);
      expect(before.refundPolicy?.[0]).toEqual({ hoursBefore: expect.any(Number), percent: 100 });
      await availability({ ...trip, from: maracaibo.id, to: caracas.id }).expect(404);
      await availability({ ...trip, serviceDate: addDays(today, -1) }).expect(404);
      // Segment without a fare: visible but not bookable online.
      const segment = (await availability({ ...trip, to: valencia.id }).expect(200))
        .body as TripAvailability;
      expect(segment).toMatchObject({ fare: null, bookable: false });

      // --- Holding seats.
      const book = (auth: string, seats: string[], extra: object = {}) =>
        http()
          .post('/api/v1/bookings')
          .set('Authorization', auth)
          .send({
            scheduleId,
            serviceDate: date,
            fromStopId: caracas.id,
            toStopId: maracaibo.id,
            passengers: seats.map((seat) => passenger(seat)),
            ...extra,
          });
      const ana = await signIn();
      await http().post('/api/v1/bookings').send({}).expect(401);
      await book(ana.auth, ['99']).expect(400);
      await book(ana.auth, ['1', '1']).expect(400);
      // The same document on two passengers is refused by the API too (ADR-184).
      await http()
        .post('/api/v1/bookings')
        .set('Authorization', ana.auth)
        .send({
          scheduleId,
          serviceDate: date,
          fromStopId: caracas.id,
          toStopId: maracaibo.id,
          passengers: [passenger('1', 12_345_678), passenger('2', 12_345_678)],
        })
        .expect(400);
      await book(ana.auth, ['1', '2', '3', '4', '5', '6', '7']).expect(400);
      await book(ana.auth, ['1'], { toStopId: valencia.id }).expect(409);

      const held = (await book(ana.auth, ['1', '2']).expect(201)).body as Booking;
      // The fares, plus the platform's service fee on top (ADR-029).
      const fee = withServiceFee('40.00', held.serviceFee!.rate);
      expect(held).toMatchObject({
        status: 'held',
        fares: '40.00',
        serviceFee: { amount: fee.fee },
        total: { amount: fee.total, currency: 'USD' },
        trip: { serviceDate: date, departsAt: `${date}T23:00:00-04:00`, serviceClass: 'sleeper' },
      });
      expect(Number(held.serviceFee!.amount)).toBeGreaterThan(0);
      expect(held.code).toMatch(/^VTP-[A-Z2-9]{6}$/);
      expect(held.passengers.map((p) => [p.seatNumber, p.fare])).toEqual([
        ['1', '20.00'],
        ['2', '20.00'],
      ]);
      const holdMs = Date.parse(held.expiresAt!) - Date.now();
      expect(holdMs).toBeGreaterThan(14 * 60_000);
      expect(holdMs).toBeLessThanOrEqual(15 * 60_000 + 5_000);

      const luis = await signIn();
      const taken = await book(luis.auth, ['2', '3']).expect(409);
      expect(taken.body.error.message).toMatch(/just taken/);
      expect(taken.body.error.reason).toBe('SEAT_TAKEN');

      // Two people racing for the same seat: exactly one wins.
      const [maria, pedro] = [await signIn(), await signIn()];
      const race = await Promise.all([book(maria.auth, ['5']), book(pedro.auth, ['5'])]);
      expect(race.map((r) => r.status).sort()).toEqual([201, 409]);

      const after = (await availability(trip).expect(200)).body as TripAvailability;
      expect(after.takenSeats).toEqual(['1', '2', '5']);
      const search = (
        await http()
          .get('/api/v1/search/departures')
          .query({ from: caracas.id, to: maracaibo.id, date })
          .expect(200)
      ).body as Departure[];
      expect(search.find((d) => d.scheduleId === scheduleId)).toMatchObject({
        seats: 30,
        seatsAvailable: 27,
      });

      // --- Availability is per stretch (ADR-184): a seat sold only up to Valencia is free from
      // Valencia on, and counts for the whole route.
      const heldTrip = sql`(select trip_id from bookings where id = ${held.id})`;
      const [seat2] = await db
        .select({ wholeTo: bookingPassengers.toSequence })
        .from(bookingPassengers)
        .where(
          and(
            sql`${bookingPassengers.tripId} = ${heldTrip}`,
            eq(bookingPassengers.seatNumber, '2'),
          ),
        );
      await db
        .update(bookingPassengers)
        .set({ toSequence: sql`${bookingPassengers.fromSequence} + 1` })
        .where(
          and(
            sql`${bookingPassengers.tripId} = ${heldTrip}`,
            eq(bookingPassengers.seatNumber, '2'),
            eq(bookingPassengers.active, true),
          ),
        );
      const fromValencia = (
        await http()
          .get('/api/v1/search/departures')
          .query({ from: valencia.id, to: maracaibo.id, date: addDays(date, 1) }) // leaves after midnight
          .expect(200)
      ).body as Departure[];
      expect(fromValencia.find((d) => d.scheduleId === scheduleId)).toMatchObject({
        seatsAvailable: 28, // seats 1 and 5 are taken there; seat 2 got off in Valencia
      });
      const wholeRoute = (
        await http()
          .get('/api/v1/search/departures')
          .query({ from: caracas.id, to: maracaibo.id, date })
          .expect(200)
      ).body as Departure[];
      expect(wholeRoute.find((d) => d.scheduleId === scheduleId)).toMatchObject({
        seatsAvailable: 27,
      });
      await db
        .update(bookingPassengers)
        .set({ toSequence: seat2!.wholeTo })
        .where(
          and(
            sql`${bookingPassengers.tripId} = ${heldTrip}`,
            eq(bookingPassengers.seatNumber, '2'),
          ),
        );

      // --- A departure that left early is no longer sold or listed (ADR-184); clearing the
      // mark brings it back.
      await db
        .update(tripRows)
        .set({ departedAt: sql`now()` })
        .where(sql`${tripRows.id} = ${heldTrip}`);
      expect(((await availability(trip).expect(200)).body as TripAvailability).bookable).toBe(
        false,
      );
      await book(luis.auth, ['9']).expect(409);
      const gone = (
        await http()
          .get('/api/v1/search/departures')
          .query({ from: caracas.id, to: maracaibo.id, date })
          .expect(200)
      ).body as Departure[];
      expect(gone.some((d) => d.scheduleId === scheduleId)).toBe(false);
      await db
        .update(tripRows)
        .set({ departedAt: null })
        .where(sql`${tripRows.id} = ${heldTrip}`);
      expect(((await availability(trip).expect(200)).body as TripAvailability).bookable).toBe(true);

      // Editing the map later does not change a trip that already exists.
      await http()
        .patch(`${org}/seat-layouts/${layout.id}`)
        .set('Authorization', owner.auth)
        .send({ seats: presetLayout('sleeper_2_1').seats.slice(0, 20) })
        .expect(200);
      expect(((await availability(trip).expect(200)).body as TripAvailability).capacity).toBe(30);

      // --- Expiry frees the seats.
      await db
        .update(bookings)
        .set({ expiresAt: sql`now() - interval '1 minute'` })
        .where(eq(bookings.id, held.id));
      expect(((await availability(trip).expect(200)).body as TripAvailability).takenSeats).toEqual([
        '5',
      ]);
      const mine = (
        await http().get('/api/v1/me/bookings').set('Authorization', ana.auth).expect(200)
      ).body as Booking[];
      expect(mine.map((b) => [b.id, b.status])).toEqual([[held.id, 'expired']]);
      expect(mine[0]!.expiresAt).toBeNull();
      const rebooked = (await book(luis.auth, ['1']).expect(201)).body as Booking;

      // --- Reviewing the company after the trip (ADR-073): only once the trip was taken.
      const review = (auth: string, body: object) =>
        http()
          .post(`/api/v1/me/bookings/${rebooked.id}/review`)
          .set('Authorization', auth)
          .send(body);
      await review(luis.auth, { rating: 5 }).expect(409);
      const [original] = await db.select().from(bookings).where(eq(bookings.id, rebooked.id));
      const problem = (auth: string, body: object) =>
        http()
          .post(`/api/v1/me/bookings/${rebooked.id}/problem-report`)
          .set('Authorization', auth)
          .send(body);
      await db.update(bookings).set({ status: 'confirmed' }).where(eq(bookings.id, rebooked.id));
      const tooEarly = await problem(luis.auth, { kind: 'overcharged' }).expect(409);
      expect(tooEarly.body.error.reason).toBe('PROBLEM_TOO_EARLY');
      await db
        .update(bookings)
        .set({
          departsAt: sql`now() - interval '9 days'`,
          arrivesAt: sql`now() - interval '8 days'`,
        })
        .where(eq(bookings.id, rebooked.id));
      await db.insert(tripStopArrivals).values({
        tripId: original!.tripId,
        stopId: original!.toStopId,
        arrivedAt: new Date(Date.now() - 6 * 24 * 60 * 60 * 1000),
      });
      expect(
        (
          (
            await http()
              .get(`/api/v1/me/bookings/${rebooked.id}`)
              .set('Authorization', luis.auth)
              .expect(200)
          ).body as Booking
        ).review,
      ).toEqual({ canReview: true, rating: null });
      await review(ana.auth, { rating: 5 }).expect(404);
      await review(luis.auth, { rating: 0 }).expect(400);
      await review(luis.auth, { rating: 5, comment: 'Cómodo y a tiempo' }).expect(200);
      expect((await review(luis.auth, { rating: 1 }).expect(409)).body.error).toMatchObject({
        reason: 'REVIEW_ALREADY_SENT',
      });
      await problem(ana.auth, { kind: 'overcharged' }).expect(404);
      await problem(luis.auth, { kind: 'other' }).expect(400);
      const createdReport = await problem(luis.auth, {
        kind: 'overcharged',
        comment: 'La tarifa cobrada fue mayor a la indicada.',
      }).expect(201);
      expect(createdReport.body).toMatchObject({
        kind: 'overcharged',
        status: 'open',
        resolution: null,
      });
      expect(
        (
          await http()
            .get(`/api/v1/me/bookings/${rebooked.id}/problem-report`)
            .set('Authorization', luis.auth)
            .expect(200)
        ).body,
      ).toMatchObject({ kind: 'overcharged', status: 'open' });
      // Scheduled arrival was eight days ago, but actual destination arrival was six days ago.
      await db
        .update(tripStopArrivals)
        .set({ arrivedAt: new Date(Date.now() - 8 * 24 * 60 * 60 * 1000) })
        .where(
          and(
            eq(tripStopArrivals.tripId, original!.tripId),
            eq(tripStopArrivals.stopId, original!.toStopId),
          ),
        );
      const closedWindow = await problem(luis.auth, { kind: 'did_not_leave' }).expect(409);
      expect(closedWindow.body.error.reason).toBe('PROBLEM_WINDOW_CLOSED');
      await db
        .update(tripStopArrivals)
        .set({ arrivedAt: new Date(Date.now() - 6 * 24 * 60 * 60 * 1000) })
        .where(
          and(
            eq(tripStopArrivals.tripId, original!.tripId),
            eq(tripStopArrivals.stopId, original!.toStopId),
          ),
        );
      const duplicateReport = await problem(luis.auth, { kind: 'did_not_leave' }).expect(409);
      expect(duplicateReport.body.error.reason).toBe('PROBLEM_ALREADY_REPORTED');
      await db
        .delete(tripStopArrivals)
        .where(
          and(
            eq(tripStopArrivals.tripId, original!.tripId),
            eq(tripStopArrivals.stopId, original!.toStopId),
          ),
        );
      await db
        .update(bookings)
        .set({
          status: original!.status,
          departsAt: original!.departsAt,
          arrivesAt: original!.arrivesAt,
        })
        .where(eq(bookings.id, rebooked.id));

      // --- Cancelling.
      // Server-sent events (ADR-303): the passenger hears about their own booking only.
      const bookingStream = await openStream(`/me/bookings/${rebooked.id}/stream`, luis.auth);
      expect(bookingStream.status).toBe(200);
      expect(bookingStream.contentType).toContain('text/event-stream');
      await bookingStream.next('ready');
      const strangerStream = await fetch(
        `http://127.0.0.1:${(app.getHttpServer().address() as { port: number }).port}/api/v1/me/bookings/${rebooked.id}/stream`,
        { headers: { Authorization: ana.auth } },
      );
      expect(strangerStream.status).toBe(404);
      await strangerStream.body?.cancel();
      await http()
        .get(`/api/v1/me/bookings/${rebooked.id}`)
        .set('Authorization', ana.auth)
        .expect(404);
      const cancelled = (
        await http()
          .post(`/api/v1/me/bookings/${rebooked.id}/cancel`)
          .set('Authorization', luis.auth)
          .expect(200)
      ).body as Booking;
      expect(cancelled.status).toBe('cancelled');
      await bookingStream.next('changed');
      bookingStream.close();
      await http()
        .post(`/api/v1/me/bookings/${rebooked.id}/cancel`)
        .set('Authorization', luis.auth)
        .expect(409);
      expect(((await availability(trip).expect(200)).body as TripAvailability).takenSeats).toEqual([
        '5',
      ]);

      // --- At most three unpaid holds per person.
      for (const seat of ['10', '11', '12']) await book(luis.auth, [seat]).expect(201);
      const hoarding = await book(luis.auth, ['13']).expect(409);
      expect(hoarding.body.error.message).toMatch(/pending bookings/);

      // Requests sent together cannot slip under the cap (ADR-170): exactly three of five hold.
      const nora = await signIn();
      const together = await Promise.all(
        ['14', '15', '16', '17', '18'].map((seat) => book(nora.auth, [seat])),
      );
      expect(together.map((r) => r.status).sort()).toEqual([201, 201, 201, 409, 409]);
      for (const won of together.filter((r) => r.status === 201)) {
        await http()
          .post(`/api/v1/me/bookings/${(won.body as Booking).id}/cancel`)
          .set('Authorization', nora.auth)
          .expect(200);
      }

      // --- Seats kept while the form is filled (ADR-175).
      const pick = (holder: string, seats: string[]) =>
        http().put('/api/v1/trips/seat-picks').send({
          scheduleId,
          serviceDate: date,
          fromStopId: caracas.id,
          toStopId: maracaibo.id,
          holder,
          seats,
        });
      const holderA = randomUUID();
      const holderB = randomUUID();
      // Duplicate values must be rejected, not silently collapsed into a single seat.
      await pick(holderA, ['20', '20']).expect(400);
      const picked = (await pick(holderA, ['20', '21']).expect(200)).body as SeatPickResult;
      expect(picked.seats).toEqual(['20', '21']);
      expect(Date.parse(picked.expiresAt!)).toBeGreaterThan(Date.now());
      // The same picks again keep their time; the seats show as picked for everyone.
      expect((await pick(holderA, ['20', '21']).expect(200)).body).toEqual(picked);
      expect(((await availability(trip).expect(200)).body as TripAvailability).pickedSeats).toEqual(
        ['20', '21'],
      );
      // Someone else cannot take them, nor book them; a seat already booked cannot be picked.
      expect((await pick(holderB, ['21', '22']).expect(409)).body.error.reason).toBe('SEAT_TAKEN');
      expect((await pick(holderB, ['5']).expect(409)).body.error.reason).toBe('SEAT_TAKEN');
      const bia = await signIn();
      expect((await book(bia.auth, ['21']).expect(409)).body.error.reason).toBe('SEAT_TAKEN');
      await book(bia.auth, ['21'], { pickToken: holderB }).expect(409);
      // Changing the picks frees the dropped seat at once.
      await pick(holderA, ['20']).expect(200);
      await pick(holderB, ['21']).expect(200);
      // Many people choosing the same seats in opposite order at once must never fail with a
      // 500 (a lock-order deadlock): each request either keeps its seats or gets a 409.
      const crowd = Array.from({ length: 12 }, () => randomUUID());
      for (let round = 0; round < 3; round++) {
        const seatsOf = (i: number) => (i % 2 ? ['24', '25', '26'] : ['26', '25', '24']);
        const results = await Promise.all(crowd.map((h, i) => pick(h, seatsOf(i))));
        for (const r of results) expect([200, 409]).toContain(r.status);
        expect(results.filter((r) => r.status === 200)).toHaveLength(1);
        // Free them for the next round.
        await db.delete(seatPicks).where(inArray(seatPicks.holder, crowd));
      }
      // Picks that ran out stop blocking and are replaced by the next person.
      await db.update(seatPicks).set({ expiresAt: sql`now() - interval '1 minute'` });
      expect(((await availability(trip).expect(200)).body as TripAvailability).pickedSeats).toEqual(
        [],
      );
      await pick(holderB, ['20']).expect(200);
      // Booking with the token takes the picks over; the others' stay.
      const booked = await book(bia.auth, ['20'], { pickToken: holderB }).expect(201);
      expect((booked.body as Booking).passengers.map((p) => p.seatNumber)).toEqual(['20']);
      expect(await db.select().from(seatPicks)).toEqual([]);
      await http()
        .post(`/api/v1/me/bookings/${(booked.body as Booking).id}/cancel`)
        .set('Authorization', bia.auth)
        .expect(200);
      // The same purchase attempt (a retry or a double tap, even together) makes one booking
      // (ADR-183); once that booking no longer holds seats, the key can be used again.
      const attempt = `attempt-${randomUUID()}`;
      const sameAttempt = () =>
        http()
          .post('/api/v1/bookings')
          .set('Authorization', bia.auth)
          .send({
            scheduleId,
            serviceDate: date,
            fromStopId: caracas.id,
            toStopId: maracaibo.id,
            passengers: [passenger('22', 18_765_432)],
            idempotencyKey: attempt,
          });
      const sent = await Promise.all([sameAttempt(), sameAttempt(), sameAttempt()]);
      expect(sent.map((r) => r.status)).toEqual([201, 201, 201]);
      const attemptIds = new Set(sent.map((r) => (r.body as Booking).id));
      expect(attemptIds.size).toBe(1);
      await http()
        .post('/api/v1/bookings')
        .set('Authorization', bia.auth)
        .send({
          scheduleId,
          serviceDate: date,
          fromStopId: caracas.id,
          toStopId: maracaibo.id,
          passengers: [passenger('23', 18_765_432)],
          idempotencyKey: attempt,
        })
        .expect(409);
      const [attemptId] = [...attemptIds];
      expect(
        await db.select().from(bookings).where(eq(bookings.idempotencyKey, attempt)),
      ).toHaveLength(1);
      const replay = (await sameAttempt().expect(201)).body as Booking;
      expect(replay.id).toBe(attemptId);
      await http()
        .post(`/api/v1/me/bookings/${attemptId}/cancel`)
        .set('Authorization', bia.auth)
        .expect(200);
      // Other holds created earlier in this scenario must not mask the idempotency-key reuse.
      await db
        .update(bookings)
        .set({ expiresAt: sql`now() - interval '1 minute'` })
        .where(and(eq(bookings.userId, bia.user.id), eq(bookings.status, 'held')));
      const again = (await book(bia.auth, ['22'], { idempotencyKey: attempt }).expect(201))
        .body as Booking;
      expect(again.id).not.toBe(attemptId);
      // A held booking whose deadline passed must release its key even before a
      // background expiry sweep updates its status from "held" to "expired".
      await db
        .update(bookings)
        .set({ expiresAt: sql`now() - interval '1 minute'` })
        .where(eq(bookings.id, again.id));
      const afterExpiry = (await book(bia.auth, ['22'], { idempotencyKey: attempt }).expect(201))
        .body as Booking;
      expect(afterExpiry.id).not.toBe(again.id);
      await http()
        .post(`/api/v1/me/bookings/${afterExpiry.id}/cancel`)
        .set('Authorization', bia.auth)
        .expect(200);
      // A seat that does not exist, or more seats than a booking allows, are rejected.
      await pick(holderA, ['99']).expect(400);
      await pick(holderA, ['1', '2', '3', '4', '6', '7', '8']).expect(400);
      await db.delete(seatPicks);

      // --- Minors (ADR-247): a birth date only under 18; accompanied, or authorized from 12.
      const yearsAgo = (years: number) => `${new Date().getUTCFullYear() - years}-01-02`;
      const withBirth = (seat: string, years: number | null) => ({
        ...passenger(seat),
        ...(years === null ? {} : { birthDate: yearsAgo(years) }),
      });
      const bookMinors = (
        auth: string,
        people: ReturnType<typeof withBirth>[],
        extra: object = {},
      ) =>
        http()
          .post('/api/v1/bookings')
          .set('Authorization', auth)
          .send({
            scheduleId,
            serviceDate: date,
            fromStopId: caracas.id,
            toStopId: maracaibo.id,
            passengers: people,
            ...extra,
          });
      const tutor = await signIn();
      // Not a date, or a date in the future, is refused.
      await bookMinors(tutor.auth, [{ ...withBirth('27', 8), birthDate: '2999-01-01' }]).expect(
        400,
      );
      // A child under 12 alone: never, even with the authorization.
      for (const extra of [{}, { minorAuthorization: true }]) {
        const lone = await bookMinors(tutor.auth, [withBirth('27', 8)], extra).expect(409);
        expect(lone.body.error.reason).toBe('MINOR_TOO_YOUNG_ALONE');
      }
      // A teenager alone needs the representative's authorization.
      const noPermit = await bookMinors(tutor.auth, [withBirth('27', 15)]).expect(409);
      expect(noPermit.body.error.reason).toBe('MINOR_NEEDS_AUTHORIZATION');
      // Authorized, the teenager travels; the booking says it is a minor, not their birth date.
      const teen = (
        await bookMinors(tutor.auth, [withBirth('27', 15)], { minorAuthorization: true }).expect(
          201,
        )
      ).body as Booking;
      expect(teen.passengers[0]).toMatchObject({ minor: true });
      expect(JSON.stringify(teen)).not.toContain('birthDate');
      // The operator's manifest flags them for the driver to ask for the authorization.
      const day = (
        await http()
          .get(`${org}/trips`)
          .query({ date })
          .set('Authorization', owner.auth)
          .expect(200)
      ).body as TripSummary[];
      const listed = (
        await http()
          .get(`${org}/trips/${day[0]!.id}/manifest`)
          .set('Authorization', owner.auth)
          .expect(200)
      ).body as TripManifest;
      expect(listed.passengers.find((p) => p.seatNumber === '27')).toMatchObject({
        minor: true,
        minorAuthorized: true,
      });
      await http()
        .post(`/api/v1/me/bookings/${teen.id}/cancel`)
        .set('Authorization', tutor.auth)
        .expect(200);
      // With an adult in the same booking, a child of 8 and a teenager need nothing else; an adult
      // who typed a birth date keeps none (only minors' dates are kept).
      const family = (
        await bookMinors(tutor.auth, [
          withBirth('27', null),
          withBirth('28', 8),
          withBirth('29', 40),
        ]).expect(201)
      ).body as Booking;
      expect(family.passengers.map((p) => p.minor)).toEqual([false, true, false]);
      await http()
        .post(`/api/v1/me/bookings/${family.id}/cancel`)
        .set('Authorization', tutor.auth)
        .expect(200);
      const kept = await db
        .select({ seat: bookingPassengers.seatNumber, birthDate: bookingPassengers.birthDate })
        .from(bookingPassengers)
        .where(eq(bookingPassengers.bookingId, family.id));
      expect(kept.find((k) => k.seat === '29')!.birthDate).toBeNull();
      expect(kept.find((k) => k.seat === '28')!.birthDate).not.toBeNull();

      // --- Operator views: trips of the day and the passenger list.
      const trips = (
        await http()
          .get(`${org}/trips`)
          .query({ date })
          .set('Authorization', owner.auth)
          .expect(200)
      ).body as TripSummary[];
      expect(trips).toEqual([
        expect.objectContaining({
          scheduleId,
          serviceDate: date,
          departureTime: '23:00',
          capacity: 30,
          heldSeats: 4,
          soldSeats: 0,
        }),
      ]);
      const manifest = (
        await http()
          .get(`${org}/trips/${trips[0]!.id}/manifest`)
          .set('Authorization', owner.auth)
          .expect(200)
      ).body as TripManifest;
      expect(manifest.passengers.map((p) => p.seatNumber)).toEqual(['5', '10', '11', '12']);
      expect(manifest.passengers[0]).toMatchObject({
        lastName: `Viajera ${run}`,
        documentType: 'V',
        bookingStatus: 'held',
        from: expect.objectContaining({ id: caracas.id }),
      });

      // A passenger with no booking is written down at the terminal (ADR-319): no seat, no money.
      const walkIn = `${org}/trips/${trips[0]!.id}/walk-ins`;
      expect(manifest.walkIns).toEqual([]);
      await http()
        .post(walkIn)
        .set('Authorization', owner.auth)
        .send({ firstName: 'Luis', lastName: `Sin reserva ${run}`, documentType: 'V' })
        .expect(400); // a document comes whole or not at all
      const written = (
        await http()
          .post(walkIn)
          .set('Authorization', owner.auth)
          .send({
            firstName: 'Luis',
            lastName: `Sin reserva ${run}`,
            documentType: 'V',
            documentNumber: '12.345.678',
          })
          .expect(201)
      ).body as WalkIn;
      expect(written).toMatchObject({ documentNumber: '12345678', voidedAt: null, from: null });
      const wasWritten = (
        await http()
          .get(`${org}/trips/${trips[0]!.id}/manifest`)
          .set('Authorization', owner.auth)
          .expect(200)
      ).body as TripManifest;
      expect(wasWritten.walkIns.map((w) => w.id)).toEqual([written.id]);
      expect(wasWritten.passengers).toHaveLength(4); // seats untouched
      await http()
        .post(`${walkIn}/${written.id}/void`)
        .set('Authorization', owner.auth)
        .send({ reason: 'La anoté dos veces' })
        .expect(200);
      await http()
        .post(`${walkIn}/${written.id}/void`)
        .set('Authorization', owner.auth)
        .send({ reason: 'Otra vez' })
        .expect(404);

      // Drivers do not see passenger data; other organizations get 404.
      const driver = await signIn();
      await http()
        .post(`${org}/invitations`)
        .set('Authorization', owner.auth)
        .send({ contactKind: 'email', destination: driver.email, role: 'driver' })
        .expect(201);
      const [invitation] = (
        await http().get('/api/v1/me/invitations').set('Authorization', driver.auth).expect(200)
      ).body as ReceivedInvitation[];
      await http()
        .post(`/api/v1/me/invitations/${invitation!.id}/accept`)
        .set('Authorization', driver.auth)
        .expect(204);
      await http()
        .get(`${org}/trips`)
        .query({ date })
        .set('Authorization', driver.auth)
        .expect(403);
      await http()
        .get(`${org}/trips/${trips[0]!.id}/manifest`)
        .set('Authorization', ana.auth)
        .expect(404);

      // A schedule with bookings is paused, not deleted.
      await http()
        .delete(`${routeUrl}/schedules/${scheduleId}`)
        .set('Authorization', owner.auth)
        .expect(409);
    },
  );
});
