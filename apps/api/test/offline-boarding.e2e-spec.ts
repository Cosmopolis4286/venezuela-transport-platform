import { randomInt, randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import {
  ticketIdFromQr,
  todayInVenezuela,
  type AuthResponse,
  type BoardingIssue,
  type Booking,
  type DriverPhotoForReview,
  type MyDriverPhoto,
  type OfflineBoardingOutcome,
  type OfflineTicketList,
  type Route,
  type Stop,
  type TicketValidation,
} from '@vtp/shared-types';
import { and, eq } from 'drizzle-orm';
import request from 'supertest';
import { DatabaseService } from '../src/database/database.service.js';
import { bookingPassengers, trips as tripsTable } from '../src/modules/bookings/bookings.schema.js';
import { offlineIncidentReports } from '../src/modules/bookings/offline-incidents.schema.js';
import { auditEvents } from '../src/modules/audit/audit.schema.js';
import { users } from '../src/modules/identity/identity.schema.js';
import { memberships } from '../src/modules/organizations/organizations.schema.js';

const expectDatabase = process.env.E2E_EXPECT_DATABASE === 'true';

describe.runIf(expectDatabase)('Boarding without signal (e2e)', () => {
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

  const register = async (name: string) => {
    const body = (
      await http()
        .post('/api/v1/auth/register')
        .send({
          email: `offline-${name}-${run}@example.test`,
          password: 'una frase larga de prueba',
          firstName: name,
          lastName: 'Prueba',
          client: 'web',
          acceptTerms: true,
        })
        .expect(201)
    ).body as AuthResponse;
    return { ...body, auth: `Bearer ${body.tokens.accessToken}` };
  };

  it(
    "keeps the day's tickets on the driver's phone, takes the boardings later and flags a double use",
    { timeout: 30_000 },
    async () => {
      const db = app.get(DatabaseService).db;
      const admin = await register('admin');
      const owner = await register('linea');
      const jose = await register('Jose');
      const maria = await register('Maria');
      const passenger = await register('pasajera');
      await db.update(users).set({ platformRole: 'admin' }).where(eq(users.id, admin.user.id));

      const stop = async (name: string) =>
        (
          await http()
            .post('/api/v1/admin/stops')
            .set('Authorization', admin.auth)
            .send({
              kind: 'stop',
              name: `${name} ${run}`,
              city: 'Casacoima',
              state: 'Delta Amacuro',
            })
            .expect(201)
        ).body as Stop;
      const triunfo = await stop('El Triunfo');
      const sanFelix = await stop('San Félix');
      const { organization } = (
        await http()
          .post('/api/v1/organizations')
          .set('Authorization', owner.auth)
          .send({
            type: 'bus_company',
            legalName: `Línea El Triunfo ${run}`,
            rif: `J-${randomInt(10_000_000, 99_999_999)}-1`,
          })
          .expect(201)
      ).body as { organization: { id: string } };
      await http()
        .post(`/api/v1/admin/organizations/${organization.id}/review`)
        .set('Authorization', admin.auth)
        .send({ decision: 'approve' })
        .expect(200);
      const org = `/api/v1/organizations/${organization.id}`;
      for (const driver of [jose, maria]) {
        await db
          .insert(memberships)
          .values({ organizationId: organization.id, userId: driver.user.id, role: 'driver' });
      }
      const route = (
        await http()
          .post(`${org}/routes`)
          .set('Authorization', owner.auth)
          .send({
            name: `El Triunfo – San Félix ${run}`,
            scope: 'suburban',
            stops: [
              { stopId: triunfo.id, minutesFromOrigin: 0 },
              { stopId: sanFelix.id, minutesFromOrigin: 45 },
            ],
          })
          .expect(201)
      ).body as Route;
      await http()
        .put(`${org}/routes/${route.id}/fares`)
        .set('Authorization', owner.auth)
        .send({
          fares: [
            { fromStopId: triunfo.id, toStopId: sanFelix.id, amount: '1.00', currency: 'USD' },
          ],
        })
        .expect(200);
      const today = todayInVenezuela();
      const created = (
        await http()
          .post(`${org}/routes/${route.id}/schedules`)
          .set('Authorization', owner.auth)
          .send({
            departureTime: '00:00',
            daysOfWeek: [0, 1, 2, 3, 4, 5, 6],
            validFrom: today,
            serviceClass: 'standard',
            seats: 4,
            headwayMinutes: 30,
            lastDepartureTime: '23:59',
          })
          .expect(201)
      ).body as Route;
      await http()
        .post(`${org}/routes/${route.id}/status`)
        .set('Authorization', owner.auth)
        .send({ status: 'active' })
        .expect(200);
      const book = (names: string[]) =>
        http()
          .post('/api/v1/bookings')
          .set('Authorization', passenger.auth)
          .send({
            scheduleId: created.schedules[0]!.id,
            serviceDate: today,
            fromStopId: triunfo.id,
            toStopId: sanFelix.id,
            passengers: names.map((firstName, index) => ({
              firstName,
              lastName: 'Prueba',
              documentType: 'V',
              documentNumber: String(18765432 + index),
            })),
          })
          .expect(201)
          .then((res) => res.body as Booking);
      const booking = await book(['Ana', 'Luis']);
      const payment = (
        await http()
          .post(`/api/v1/me/bookings/${booking.id}/payments`)
          .set('Authorization', passenger.auth)
          .send({ method: 'usdt' })
          .expect(201)
      ).body as { id: string };
      const paid = (
        await http()
          .post(`/api/v1/me/payments/${payment.id}/simulate`)
          .set('Authorization', passenger.auth)
          .send({})
          .expect(200)
      ).body as Booking;
      const [ana, luis] = paid.passengers.map((p) => ticketIdFromQr(p.ticket!.qr)!);
      // Booked but never paid: it is not on the phone.
      const unpaid = await book(['Pedro']);
      const [pedro] = await db
        .select({ id: bookingPassengers.id })
        .from(bookingPassengers)
        .where(eq(bookingPassengers.bookingId, unpaid.id));

      // --- The phone downloads the line's tickets while it has signal.
      await http().get(`${org}/tickets/offline`).set('Authorization', passenger.auth).expect(404);
      const list = (
        await http().get(`${org}/tickets/offline`).set('Authorization', maria.auth).expect(200)
      ).body as OfflineTicketList;
      const mine = list.tickets.filter((t) => t.route.id === route.id);
      expect(mine.map((t) => t.ticketId).sort()).toEqual([ana, luis].sort());
      expect(mine[0]).toMatchObject({
        open: true,
        bookingCode: paid.code,
        documentHint: 'V-•••5432',
        boardedAt: null,
        from: expect.objectContaining({ id: triunfo.id }),
      });
      expect(JSON.stringify(mine)).not.toContain('18765432');

      // --- José boards Ana with signal; María, without signal, also boards Ana and Luis.
      const validated = (
        await http()
          .post(`${org}/tickets/validate`)
          .set('Authorization', jose.auth)
          .send({ qr: paid.passengers[0]!.ticket!.qr })
          .expect(200)
      ).body as TicketValidation;
      expect(validated.result).toBe('boarded');

      // --- Or by the 4-digit PIN the passenger says aloud (ADR-052), only on its own departure.
      const [anaPin, luisPin] = paid.passengers.map((p) => p.ticket!.pin!);
      expect(anaPin).toMatch(/^\d{4}$/);
      expect(luisPin).not.toBe(anaPin);
      expect(unpaid.passengers[0]!.ticket).toBeNull();
      expect(mine.find((t) => t.ticketId === ana)).toMatchObject({
        pin: anaPin,
        tripId: paid.trip.id,
      });
      const byPin = (pin: string, tripId = paid.trip.id) =>
        http()
          .post(`${org}/tickets/validate`)
          .set('Authorization', jose.auth)
          .send({ tripId, pin });
      expect(((await byPin(` ${anaPin} `).expect(200)).body as TicketValidation).result).toBe(
        'already_boarded',
      );
      await byPin(anaPin!, '00000000-0000-4000-8000-000000000001').expect(404);
      await byPin('12a4').expect(400);
      // María's first phone registers as trusted on its first sync (ADR-193).
      const PHONE_A = 'phone-a-0123456789';
      const PHONE_B = 'phone-b-0123456789';
      const sendFrom = (deviceId: string | undefined, boardings: object[]) =>
        http()
          .post(`${org}/tickets/offline-boardings`)
          .set('Authorization', maria.auth)
          .send({ boardings, deviceId, deviceLabel: 'android 15' })
          .expect(200)
          .then((res) => res.body as OfflineBoardingOutcome[]);
      // prettier-ignore
      const sendAs = (who: typeof maria, deviceId: string, boardings: object[]) =>
        http()
          .post(`${org}/tickets/offline-boardings`)
          .set('Authorization', who.auth)
          .send({ boardings, deviceId, deviceLabel: 'android 15' })
          .expect(200)
          .then((res) => res.body as OfflineBoardingOutcome[]);
      const send = (boardings: object[]) => sendAs(maria, PHONE_A, boardings);
      const scannedAt = new Date(Date.now() - 20 * 60_000).toISOString();
      const later = new Date(Date.now() + 3_600_000).toISOString();
      const unknown = '00000000-0000-4000-8000-000000000000';
      const boardings = [
        { ticketId: ana, boardedAt: scannedAt },
        { ticketId: luis, boardedAt: later },
        { ticketId: pedro!.id, boardedAt: scannedAt },
        { ticketId: unknown, boardedAt: scannedAt },
      ];
      expect(await send(boardings)).toEqual([
        { ticketId: ana, result: 'already_boarded' },
        { ticketId: luis, result: 'boarded' },
        { ticketId: pedro!.id, result: 'not_paid' },
        { ticketId: unknown, result: 'not_found' },
      ]);
      // A boarding time in the future is taken as now.
      const [luisRow] = await db
        .select({ boardedAt: bookingPassengers.boardedAt })
        .from(bookingPassengers)
        .where(eq(bookingPassengers.id, luis!));
      expect(luisRow!.boardedAt!.getTime()).toBeLessThanOrEqual(Date.now());
      // Sending the same again (the phone lost the answer) changes nothing.
      expect((await send(boardings)).map((o) => o.result)).toEqual([
        'already_boarded',
        'already_boarded',
        'not_paid',
        'not_found',
      ]);
      await http()
        .post(`${org}/tickets/offline-boardings`)
        .set('Authorization', maria.auth)
        .send({ boardings: [{ ticketId: 'no', boardedAt: scannedAt }] })
        .expect(400);

      // --- The line sees what to review; drivers do not (bookings.view).
      await http()
        .get(`${org}/tickets/boarding-issues`)
        .set('Authorization', maria.auth)
        .expect(403);
      const issues = (
        await http()
          .get(`${org}/tickets/boarding-issues?date=${today}`)
          .set('Authorization', owner.auth)
          .expect(200)
      ).body as BoardingIssue[];
      expect(issues.filter((i) => i.route.id === route.id)).toHaveLength(2);
      expect(issues.find((i) => i.kind === 'double_use')).toMatchObject({
        bookingCode: paid.code,
        passengerName: 'Ana Prueba',
        first: { driverName: 'Jose Prueba' },
        second: { driverName: 'Maria Prueba', boardedAt: scannedAt },
      });
      expect(issues.find((i) => i.kind === 'not_paid')).toMatchObject({
        bookingCode: unpaid.code,
        first: null,
      });

      // --- The phone's clock is not trusted (ADR-185): a boarding reported outside the ticket's
      // window (here, 40 hours ago) is not accepted, becomes an issue, and leaves the ticket free
      // to be scanned properly. A cancelled trip is not boardable either.
      const lateBooking = await book(['Eva']);
      const latePayment = (
        await http()
          .post(`/api/v1/me/bookings/${lateBooking.id}/payments`)
          .set('Authorization', passenger.auth)
          .send({ method: 'usdt' })
          .expect(201)
      ).body as { id: string };
      const latePaid = (
        await http()
          .post(`/api/v1/me/payments/${latePayment.id}/simulate`)
          .set('Authorization', passenger.auth)
          .send({})
          .expect(200)
      ).body as Booking;
      const eva = ticketIdFromQr(latePaid.passengers[0]!.ticket!.qr)!;
      const stale = new Date(Date.now() - 40 * 3_600_000).toISOString();
      expect(await send([{ ticketId: eva, boardedAt: stale }])).toEqual([
        { ticketId: eva, result: 'outside_window' },
      ]);
      expect(await send([{ ticketId: eva, boardedAt: stale }])).toEqual([
        { ticketId: eva, result: 'outside_window' },
      ]); // sending it again does not repeat the issue
      const [evaRow] = await db
        .select({ boardedAt: bookingPassengers.boardedAt })
        .from(bookingPassengers)
        .where(eq(bookingPassengers.id, eva));
      expect(evaRow!.boardedAt).toBeNull();
      const windowIssues = (
        await http()
          .get(`${org}/tickets/boarding-issues?date=${today}`)
          .set('Authorization', owner.auth)
          .expect(200)
      ).body as BoardingIssue[];
      expect(windowIssues.filter((i) => i.kind === 'outside_window')).toHaveLength(1);
      // The same ticket, reported at a time inside the window, boards.
      expect(await send([{ ticketId: eva, boardedAt: scannedAt }])).toEqual([
        { ticketId: eva, result: 'boarded' },
      ]);

      // --- Phones (ADR-193): a second phone of the same driver is accepted but reviewed until
      // the line approves it; a revoked one is refused; no id at all is never trusted.
      const payNew = async (names: string[]) => {
        const created = await book(names);
        const pay = (
          await http()
            .post(`/api/v1/me/bookings/${created.id}/payments`)
            .set('Authorization', passenger.auth)
            .send({ method: 'usdt' })
            .expect(201)
        ).body as { id: string };
        const done = (
          await http()
            .post(`/api/v1/me/payments/${pay.id}/simulate`)
            .set('Authorization', passenger.auth)
            .send({})
            .expect(200)
        ).body as Booking;
        return done.passengers.map((p) => ticketIdFromQr(p.ticket!.qr)!);
      };
      const [rosa, pablo, sara] = await payNew(['Rosa', 'Pablo', 'Sara']);
      const devicesUrl = `${org}/field-devices`;
      const listDevices = async () =>
        (await http().get(devicesUrl).set('Authorization', owner.auth).expect(200)).body as {
          id: string;
          label: string | null;
          status: string;
          user: { id: string };
        }[];
      const issuesOf = async (kind: string) =>
        (
          (
            await http()
              .get(`${org}/tickets/boarding-issues?date=${today}`)
              .set('Authorization', owner.auth)
              .expect(200)
          ).body as BoardingIssue[]
        ).filter((i) => i.kind === kind);
      await http().get(devicesUrl).set('Authorization', maria.auth).expect(403);
      expect(await sendFrom(PHONE_B, [{ ticketId: rosa, boardedAt: scannedAt }])).toEqual([
        { ticketId: rosa, result: 'boarded' },
      ]);
      const phones = (await listDevices()).filter((d) => d.user.id === maria.user.id);
      expect(phones.map((d) => d.status).sort()).toEqual(['pending', 'trusted']);
      expect(await issuesOf('unknown_device')).toHaveLength(1);
      const phoneB = phones.find((d) => d.status === 'pending')!;
      const decide = (id: string, decision: string, who = owner) =>
        http()
          .post(`${devicesUrl}/${id}/decision`)
          .set('Authorization', who.auth)
          .send({ decision });
      await decide(phoneB.id, 'approve', maria).expect(403);
      await decide(phoneB.id, 'revoke').expect(200);
      await decide(phoneB.id, 'revoke')
        .expect(409)
        .expect((res) => expect(res.body.error.reason).toBe('FIELD_DEVICE_ALREADY_DECIDED'));
      expect(await sendFrom(PHONE_B, [{ ticketId: pablo, boardedAt: scannedAt }])).toEqual([
        { ticketId: pablo, result: 'device_revoked' },
      ]);
      const [pabloRow] = await db
        .select({ boardedAt: bookingPassengers.boardedAt })
        .from(bookingPassengers)
        .where(eq(bookingPassengers.id, pablo!));
      expect(pabloRow!.boardedAt).toBeNull();
      expect(await issuesOf('device_revoked')).toHaveLength(1);
      await decide(phoneB.id, 'approve').expect(200);
      expect(await sendFrom(PHONE_B, [{ ticketId: pablo, boardedAt: scannedAt }])).toEqual([
        { ticketId: pablo, result: 'boarded' },
      ]);
      expect(await issuesOf('unknown_device')).toHaveLength(1); // trusted now: nothing new
      expect(await sendFrom(undefined, [{ ticketId: sara, boardedAt: scannedAt }])).toEqual([
        { ticketId: sara, result: 'boarded' },
      ]);
      expect(await issuesOf('unknown_device')).toHaveLength(2);

      // Two drivers can scan the same offline ticket at almost the same time. Only one update
      // wins; the incident must retain the first driver's identity and timestamp.
      // prettier-ignore
      {
      const raceBooking = await book(['Elena']);
      const racePayment = (
        await http()
          .post(`/api/v1/me/bookings/${raceBooking.id}/payments`)
          .set('Authorization', passenger.auth)
          .send({ method: 'usdt' })
          .expect(201)
      ).body as { id: string };
      const racePaid = (
        await http()
          .post(`/api/v1/me/payments/${racePayment.id}/simulate`)
          .set('Authorization', passenger.auth)
          .send({})
          .expect(200)
      ).body as Booking;
      const raceTicket = ticketIdFromQr(racePaid.passengers[0]!.ticket!.qr)!;
      const simultaneous = await Promise.all([
        sendAs(maria, PHONE_A, [{ ticketId: raceTicket, boardedAt: scannedAt }]),
        sendAs(jose, 'phone-jose-0123456789', [
          { ticketId: raceTicket, boardedAt: scannedAt },
        ]),
      ]);
      expect(simultaneous.flat().map((o) => o.result).sort()).toEqual([
        'already_boarded',
        'boarded',
      ]);
      const winner = simultaneous[0]![0]!.result === 'boarded' ? maria : jose;
      const loser = winner.user.id === maria.user.id ? jose : maria;
      const raceIssues = await issuesOf('double_use');
      const loserName = `${loser.user.firstName} ${loser.user.lastName}`;
      const raceIssue = raceIssues.find((i) => i.second.driverName === loserName);
      expect(raceIssue).toMatchObject({
        first: { driverName: `${winner.user.firstName} ${winner.user.lastName}` },
        second: { driverName: `${loser.user.firstName} ${loser.user.lastName}` },
      });
      }

      // Another account's phone cannot be decided from this organization.
      await decide(randomUUID(), 'approve').expect(404);

      // --- "Vecino verificado" (ADR-053): José sends a selfie, the line approves it, Ana sees it.
      const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.from('jpeg')]);
      const sendPhoto = (who: typeof jose, file: Buffer, name = 'selfie.jpg') =>
        http()
          .put('/api/v1/me/driver-photo')
          .set('Authorization', who.auth)
          .attach('file', file, name);
      await sendPhoto(passenger, JPEG).expect(403);
      await sendPhoto(jose, Buffer.from('%PDF-1.4 no'), 'x.pdf').expect(400);
      const sent = (await sendPhoto(jose, JPEG).expect(200)).body as MyDriverPhoto;
      expect(sent).toMatchObject({ approved: null, latest: { status: 'pending' } });
      const photoId = sent.latest!.id;

      // Once the line assigns him, whoever paid sees who drives; the photo only once approved.
      await db
        .update(tripsTable)
        .set({ driverUserId: jose.user.id })
        .where(eq(tripsTable.id, paid.trip.id));

      // A driver only handles the trips assigned to them: María (not assigned) no longer sees
      // or checks these tickets, José does, and the owner (not a driver) can still check any.
      const qr = paid.passengers[0]!.ticket!.qr;
      await http()
        .post(`${org}/tickets/validate`)
        .set('Authorization', maria.auth)
        .send({ qr })
        .expect(404);
      // A boarding queued by the former driver after reassignment is rejected and audited.
      // It must not become a successful boarding or a duplicate-use issue.
      // Two devices/retries can race on the first sync: both are rejected, but only one
      // incident and one idempotency claim may be persisted.
      const rejectedSync = () =>
        http()
          .post(`${org}/tickets/offline-boardings`)
          .set('Authorization', maria.auth)
          .send({ boardings: [{ ticketId: ana, boardedAt: scannedAt }] })
          .expect(200)
          .then((res) => res.body);
      const rejected = await Promise.all([rejectedSync(), rejectedSync()]);
      expect(rejected).toEqual([
        [{ ticketId: ana, result: 'not_found' }],
        [{ ticketId: ana, result: 'not_found' }],
      ]);
      const incidents = await db
        .select()
        .from(auditEvents)
        .where(
          and(
            eq(auditEvents.action, 'ticket.offline_rejected_reassigned'),
            eq(auditEvents.actorUserId, maria.user.id),
          ),
        );
      expect(incidents).toHaveLength(1);
      const reportClaims = await db
        .select()
        .from(offlineIncidentReports)
        .where(
          and(
            eq(offlineIncidentReports.actorUserId, maria.user.id),
            eq(offlineIncidentReports.passengerId, ana!),
            eq(offlineIncidentReports.assignedDriverUserId, jose.user.id),
          ),
        );
      expect(reportClaims).toHaveLength(1);
      expect(incidents[0]!.metadata).toMatchObject({
        passengerId: ana,
        assignedDriverUserId: jose.user.id,
        organizationId: organization.id,
      });
      const marias = (
        await http().get(`${org}/tickets/offline`).set('Authorization', maria.auth).expect(200)
      ).body as OfflineTicketList;
      expect(marias.tickets.filter((t) => t.route.id === route.id)).toHaveLength(0);
      const joses = (
        await http().get(`${org}/tickets/offline`).set('Authorization', jose.auth).expect(200)
      ).body as OfflineTicketList;
      expect(joses.tickets.filter((t) => t.route.id === route.id).length).toBeGreaterThan(0);
      const again = (
        await http()
          .post(`${org}/tickets/validate`)
          .set('Authorization', jose.auth)
          .send({ qr })
          .expect(200)
      ).body as TicketValidation;
      expect(again.result).toBe('already_boarded');
      await http()
        .post(`${org}/tickets/validate`)
        .set('Authorization', owner.auth)
        .send({ qr })
        .expect(200);
      const myBooking = async (id: string) =>
        (
          await http()
            .get(`/api/v1/me/bookings/${id}`)
            .set('Authorization', passenger.auth)
            .expect(200)
        ).body as Booking;
      expect((await myBooking(paid.id)).trip).toMatchObject({
        driver: { name: 'Jose Prueba', photo: false, rating: { average: null, count: 0 } },
        vehicle: null,
      });
      expect((await myBooking(unpaid.id)).trip.driver).toBeNull();
      const photoOf = (id: string, who = passenger) =>
        http().get(`/api/v1/me/bookings/${id}/driver-photo`).set('Authorization', who.auth);
      await photoOf(paid.id).expect(404);

      // The owner reviews (members.manage); a driver of the line cannot.
      await http().get(`${org}/driver-photos`).set('Authorization', maria.auth).expect(403);
      const queue = (
        await http().get(`${org}/driver-photos`).set('Authorization', owner.auth).expect(200)
      ).body as DriverPhotoForReview[];
      expect(queue).toEqual([
        expect.objectContaining({
          id: photoId,
          driver: expect.objectContaining({ userId: jose.user.id }),
          replacesApproved: false,
        }),
      ]);
      const file = await http()
        .get(`${org}/driver-photos/${photoId}/file`)
        .set('Authorization', owner.auth)
        .expect(200);
      expect(file.headers['content-type']).toBe('image/jpeg');
      const review = (body: object) =>
        http()
          .post(`${org}/driver-photos/${photoId}/review`)
          .set('Authorization', owner.auth)
          .send(body);
      await review({ decision: 'reject' }).expect(400);
      await review({ decision: 'approve' }).expect(200);
      expect((await review({ decision: 'approve' }).expect(409)).body.error.reason).toBe(
        'RELOAD_AND_RETRY',
      );
      expect((await myBooking(paid.id)).trip.driver).toEqual({
        name: 'Jose Prueba',
        photo: true,
        rating: { average: null, count: 0 },
      });
      expect((await photoOf(paid.id).expect(200)).headers['content-type']).toBe('image/jpeg');
      // Only to whoever paid that booking.
      await photoOf(paid.id, maria).expect(404);
      expect(
        (await http().get('/api/v1/me/driver-photo').set('Authorization', jose.auth).expect(200))
          .body,
      ).toMatchObject({ approved: { id: photoId, status: 'approved' }, latest: null });
    },
  );
});
