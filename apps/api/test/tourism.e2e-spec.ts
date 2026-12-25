import { randomInt, randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import type {
  AuthResponse,
  CatalogDestination,
  OtpChallengeResponse,
  AdminTourismBooking,
  Payment,
  PaymentOption,
  TourismBooking,
  TourismDeparture,
  TourismItem,
  TourismCancellationQuote,
  TourismReviews,
} from '@vtp/shared-types';
import { and, eq } from 'drizzle-orm';
import request from 'supertest';
import { setOfficialRate } from './support/official-rate.js';
import { DatabaseService } from '../src/database/database.service.js';
import { users } from '../src/modules/identity/identity.schema.js';
import { notifications } from '../src/modules/notifications/notifications.schema.js';
import { NotificationsService } from '../src/modules/notifications/notifications.service.js';
import { tourismDepartures } from '../src/modules/tourism/tourism.schema.js';
import { settlementEntries } from '../src/modules/settlements/settlements.schema.js';
import type { OtpMessage, OtpSender } from '../src/modules/identity/otp/otp-sender.js';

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

describe.runIf(expectDatabase)('Tourism and detail pages (e2e)', () => {
  let app: NestExpressApplication;
  const otp = new CapturingOtpSender();
  const http = () => request(app.getHttpServer());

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

  const signIn = async (role?: 'admin' | 'finance' | 'reviewer') => {
    const email = `site-e2e-${randomUUID()}@example.com`;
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
    if (role) {
      await app
        .get(DatabaseService)
        .db.update(users)
        .set({ platformRole: role })
        .where(eq(users.id, res.user.id));
    }
    return `Bearer ${res.tokens.accessToken}`;
  };

  const item = (slug: string, over: object = {}) => ({
    slug,
    kind: 'package',
    published: true,
    featured: false,
    position: 10,
    city: 'Tucupita',
    state: 'Delta Amacuro',
    priceFrom: '45',
    durationLabel: '2 días',
    gallery: [],
    content: { es: { title: 'Delta del Orinoco', summary: 'Dos días en el delta.' } },
    ...over,
  });

  it('lets only administrators manage tourism and shows the public only what is published', async () => {
    const slug = `delta-${randomUUID().slice(0, 8)}`;
    await http().post('/api/v1/admin/tourism').send(item(slug)).expect(401);
    for (const role of [undefined, 'finance', 'reviewer'] as const) {
      const auth = await signIn(role);
      await http().get('/api/v1/admin/tourism').set('Authorization', auth).expect(403);
      await http()
        .post('/api/v1/admin/tourism')
        .set('Authorization', auth)
        .send(item(slug))
        .expect(403);
    }
    const admin = await signIn('admin');
    const as = (req: request.Test) => req.set('Authorization', admin);
    // Checks: a title in Spanish, a valid address, a valid price.
    await as(http().post('/api/v1/admin/tourism'))
      .send(item(slug, { content: { en: { title: 'x' } } }))
      .expect(400);
    await as(http().post('/api/v1/admin/tourism')).send(item('Mala Dirección')).expect(400);
    await as(http().post('/api/v1/admin/tourism'))
      .send(item(slug, { priceFrom: '-3' }))
      .expect(400);
    const created = (
      await as(http().post('/api/v1/admin/tourism'))
        .send(item(slug, { published: false }))
        .expect(201)
    ).body as TourismItem;
    expect(created.priceFrom).toBe('45.00');
    await as(http().post('/api/v1/admin/tourism')).send(item(slug)).expect(409);
    // Hidden until published.
    await http().get(`/api/v1/tourism/${slug}`).expect(404);
    let list = (await http().get('/api/v1/tourism').expect(200)).body as TourismItem[];
    expect(list.some((x) => x.slug === slug)).toBe(false);
    await as(http().put(`/api/v1/admin/tourism/${created.id}`))
      .send(item(slug, { published: true, featured: true }))
      .expect(200);
    const open = (await http().get(`/api/v1/tourism/${slug}`).expect(200)).body as TourismItem;
    expect(open.content.es?.title).toBe('Delta del Orinoco');
    list = (await http().get('/api/v1/tourism?kind=package').expect(200)).body as TourismItem[];
    expect(list.some((x) => x.slug === slug)).toBe(true);
    list = (await http().get('/api/v1/tourism?kind=place').expect(200)).body as TourismItem[];
    expect(list.some((x) => x.slug === slug)).toBe(false);
    await as(http().delete(`/api/v1/admin/tourism/${created.id}`)).expect(204);
    await http().get(`/api/v1/tourism/${slug}`).expect(404);
  });

  it('answers 404 for unknown details and lets admins write about a destination', async () => {
    const missing = randomUUID();
    for (const path of ['routes', 'companies', 'destinations', 'terminals']) {
      await http().get(`/api/v1/catalog/${path}/${missing}`).expect(404);
      await http().get(`/api/v1/catalog/${path}/not-a-uuid`).expect(400);
    }
    const auth = await signIn('reviewer');
    await http().get('/api/v1/admin/destinations').set('Authorization', auth).expect(403);
    const admin = await signIn('admin');
    const rows = (
      await http().get('/api/v1/admin/destinations').set('Authorization', admin).expect(200)
    ).body as CatalogDestination[];
    const first = rows[0];
    if (!first) return; // No terminals in this database: nothing to write about.
    const put = await http()
      .put(`/api/v1/admin/destinations/${first.stopId}`)
      .set('Authorization', admin)
      .send({ content: { es: { summary: ' Ciudad del delta ', body: '' } } })
      .expect(200);
    expect(put.body.content).toEqual({ es: { summary: 'Ciudad del delta' } });
    const open = await http().get(`/api/v1/catalog/destinations/${first.stopId}`).expect(200);
    expect(open.body.content.es.summary).toBe('Ciudad del delta');
    // The list carries what the Destinos page compares (ADR-261).
    const listed = (await http().get('/api/v1/catalog/destinations').expect(200)).body as {
      stopId: string;
      routesOut: number;
      companies: number;
      cheapestFare: unknown;
      summaries: { es?: string };
    }[];
    const row = listed.find((item) => item.stopId === first.stopId);
    expect(row).toMatchObject({ summaries: { es: 'Ciudad del delta' } });
    expect(typeof row?.routesOut).toBe('number');
    expect(typeof row?.companies).toBe('number');
    expect(row).toHaveProperty('cheapestFare');
    await http()
      .put(`/api/v1/admin/destinations/${first.stopId}`)
      .set('Authorization', admin)
      .send({ content: {} })
      .expect(200);
  });

  it('keeps the gallery (https only, no repeats, at most 8), what is included and the policy', async () => {
    const admin = await signIn('admin');
    const slug = `galeria-${randomUUID().slice(0, 8)}`;
    const photos = Array.from({ length: 10 }, (_, i) => `https://fotos.example.com/${i}.jpg`);
    const created = (
      await http()
        .post('/api/v1/admin/tourism')
        .set('Authorization', admin)
        .send(
          item(slug, {
            gallery: [photos[0], photos[0], 'http://inseguro.example.com/a.jpg', ' ', ...photos],
            content: {
              es: {
                title: 'Salto Ángel',
                includes: '- Lancha\n- Comidas',
                excludes: 'Propinas',
                cancellation: 'Gratis hasta 48 horas antes.',
              },
            },
          }),
        )
        .expect(201)
    ).body as TourismItem;
    expect(created.gallery).toEqual(photos.slice(0, 8));
    expect(created.code).toMatch(/^TUR-[0-9A-F]{6}$/);
    const read = (await http().get(`/api/v1/tourism/${slug}`).expect(200)).body as TourismItem;
    expect(read.content.es).toMatchObject({
      includes: '- Lancha\n- Comidas',
      excludes: 'Propinas',
      cancellation: 'Gratis hasta 48 horas antes.',
    });
    expect(read.code).toBe(created.code);
  });

  it('manages dated departures with a seat limit and shows the public only the open upcoming ones', async () => {
    const admin = await signIn('admin');
    const as = (req: request.Test) => req.set('Authorization', admin);
    const slug = `salidas-${randomUUID().slice(0, 8)}`;
    const created = (await as(http().post('/api/v1/admin/tourism')).send(item(slug)).expect(201))
      .body as TourismItem;
    const day = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString();
    const body = (n: number, over: object = {}) => ({
      startsAt: day(n),
      capacity: 8,
      price: null,
      status: 'open',
      ...over,
    });
    const path = `/api/v1/admin/tourism/${created.id}/departures`;
    await http().post(path).send(body(5)).expect(401);
    await as(http().post(path)).send(body(-1)).expect(400);
    await as(http().post(path))
      .send(body(5, { capacity: 0 }))
      .expect(400);
    const first = (await as(http().post(path)).send(body(10)).expect(201)).body as TourismDeparture;
    expect(first).toMatchObject({
      capacity: 8,
      booked: 0,
      available: 8,
      price: '45.00',
      ownPrice: null,
    });
    const second = (
      await as(http().post(path))
        .send(body(3, { price: '60' }))
        .expect(201)
    ).body as TourismDeparture;
    expect(second).toMatchObject({ price: '60.00', ownPrice: '60.00' });
    await as(http().post(path))
      .send({ ...body(3), startsAt: second.startsAt })
      .expect(409);
    const cancelled = (
      await as(http().post(path))
        .send(body(20, { status: 'cancelled' }))
        .expect(201)
    ).body as TourismDeparture;

    // The public sees the two open ones, soonest first; cancelled stay out.
    const open = (await http().get(`/api/v1/tourism/${slug}/departures`).expect(200))
      .body as TourismDeparture[];
    expect(open.map((d) => d.id)).toEqual([second.id, first.id]);
    expect(open.some((d) => d.id === cancelled.id)).toBe(false);
    expect(((await as(http().get(path)).expect(200)).body as TourismDeparture[]).length).toBe(3);

    // Edit and delete; an unpublished offer hides its departures.
    const edited = (
      await as(http().put(`/api/v1/admin/tourism/departures/${first.id}`))
        .send({ ...body(10), startsAt: first.startsAt, capacity: 12 })
        .expect(200)
    ).body as TourismDeparture;
    expect(edited.capacity).toBe(12);
    await as(http().delete(`/api/v1/admin/tourism/departures/${cancelled.id}`)).expect(204);
    await as(http().delete(`/api/v1/admin/tourism/departures/${cancelled.id}`)).expect(404);
    await as(http().put(`/api/v1/admin/tourism/${created.id}`))
      .send(item(slug, { published: false }))
      .expect(200);
    await http().get(`/api/v1/tourism/${slug}/departures`).expect(404);
  });

  it('holds seats for a booking, takes the payment and confirms it, without overselling', async () => {
    const admin = await signIn('admin');
    const as = (req: request.Test) => req.set('Authorization', admin);
    const slug = `reserva-${randomUUID().slice(0, 8)}`;
    const offer = (await as(http().post('/api/v1/admin/tourism')).send(item(slug)).expect(201))
      .body as TourismItem;
    const departure = (
      await as(http().post(`/api/v1/admin/tourism/${offer.id}/departures`))
        .send({
          startsAt: new Date(Date.now() + 5 * 86_400_000).toISOString(),
          capacity: 3,
          price: '20',
          status: 'open',
        })
        .expect(201)
    ).body as TourismDeparture;
    const ana = await signIn();
    const luis = await signIn();
    const book = (auth: string, over: object = {}) =>
      http()
        .post('/api/v1/me/tourism-bookings')
        .set('Authorization', auth)
        .send({
          departureId: departure.id,
          seats: 2,
          contactName: 'Ana Pérez',
          contactPhone: '04141234567',
          ...over,
        });
    await http().post('/api/v1/me/tourism-bookings').send({}).expect(401);
    await book(ana, { seats: 0 }).expect(400);
    await book(ana, { seats: 11 }).expect(400);

    // Two seats held: only one is left, so a second pair is refused and one is allowed.
    const held = (await book(ana).expect(201)).body as TourismBooking;
    expect(held).toMatchObject({
      status: 'pending_payment',
      seats: 2,
      unitPrice: '20.00',
      total: '40.00',
    });
    expect(held.code).toMatch(/^TB-[A-Z2-9]{6}$/);
    const left = async () =>
      (
        (await http().get(`/api/v1/tourism/${slug}/departures`).expect(200))
          .body as TourismDeparture[]
      )[0]!.available;
    expect(await left()).toBe(1);
    const refused = await book(luis).expect(409);
    expect(refused.body.reason ?? refused.body.error?.reason).toBe('TOURISM_NOT_ENOUGH_SEATS');
    const single = (await book(luis, { seats: 1 }).expect(201)).body as TourismBooking;
    expect(await left()).toBe(0);
    await book(ana, { seats: 1 }).expect(409);

    // Another traveler cannot read it; the owner cancels the unpaid one and the seat returns.
    await http()
      .get(`/api/v1/me/tourism-bookings/${held.id}`)
      .set('Authorization', luis)
      .expect(404);
    await http()
      .post(`/api/v1/me/tourism-bookings/${single.id}/cancel`)
      .set('Authorization', luis)
      .expect(200);
    expect(await left()).toBe(1);

    // Paying: options at the platform's rates, then the simulated provider confirms it.
    await setOfficialRate(app);
    const options = (
      await http()
        .get(`/api/v1/me/tourism-bookings/${held.id}/payment-options`)
        .set('Authorization', ana)
        .expect(200)
    ).body as PaymentOption[];
    expect(options).toEqual(
      expect.arrayContaining([expect.objectContaining({ method: 'usdt', amount: '40.00' })]),
    );
    const payment = (
      await http()
        .post(`/api/v1/me/tourism-bookings/${held.id}/payments`)
        .set('Authorization', ana)
        .send({ method: 'usdt' })
        .expect(201)
    ).body as Payment;
    expect(payment).toMatchObject({ tourismBookingId: held.id, bookingId: null, tripPackId: null });
    expect(payment.reference.startsWith(held.code)).toBe(true);
    await http()
      .post(`/api/v1/me/tourism-bookings/${held.id}/payments`)
      .set('Authorization', luis)
      .send({ method: 'usdt' })
      .expect(404);
    const paid = (
      await http()
        .post(`/api/v1/me/payments/${payment.id}/simulate`)
        .set('Authorization', ana)
        .send({})
        .expect(200)
    ).body as TourismBooking;
    expect(paid).toMatchObject({
      id: held.id,
      status: 'confirmed',
      paymentDueAt: null,
      payment: expect.objectContaining({ status: 'confirmed' }),
    });
    expect(await left()).toBe(1);
    // Nobody else can cancel a paid booking, and its departure cannot shrink below what is sold.
    await http()
      .post(`/api/v1/me/tourism-bookings/${held.id}/cancel`)
      .set('Authorization', luis)
      .expect(404);
    await as(http().put(`/api/v1/admin/tourism/departures/${departure.id}`))
      .send({ startsAt: departure.startsAt, capacity: 1, price: '20', status: 'open' })
      .expect(409);
    await as(http().delete(`/api/v1/admin/tourism/departures/${departure.id}`)).expect(409);

    // Staff see the travelers; the traveler sees the booking in the list.
    const travelers = (
      await as(http().get(`/api/v1/admin/tourism/departures/${departure.id}/bookings`)).expect(200)
    ).body as AdminTourismBooking[];
    expect(travelers.find((b) => b.id === held.id)).toMatchObject({ paid: true, seats: 2 });
    const mine = (
      await http().get('/api/v1/me/tourism-bookings').set('Authorization', ana).expect(200)
    ).body as TourismBooking[];
    expect(mine.map((b) => b.id)).toContain(held.id);
  });

  it('lets a tourism operator run its own offers, sell them and earn its share (ADR-261)', async () => {
    const admin = await signIn('admin');
    const reviewer = await signIn('reviewer');
    const registerOperator = async (name: string) => {
      const owner = await signIn();
      const org = (
        await http()
          .post('/api/v1/organizations')
          .set('Authorization', owner)
          .send({
            type: 'tourism_operator',
            legalName: name,
            rif: `J-${randomInt(10_000_000, 99_999_999)}-${randomInt(0, 9)}`,
          })
          .expect(201)
      ).body as { organization: { id: string; type: string } };
      expect(org.organization.type).toBe('tourism_operator');
      await http()
        .post(`/api/v1/admin/organizations/${org.organization.id}/review`)
        .set('Authorization', reviewer)
        .send({ decision: 'approve' })
        .expect(200);
      return { owner, id: org.organization.id };
    };
    const lodge = await registerOperator('Campamento Warao C.A.');
    const other = await registerOperator('Otra Agencia C.A.');
    const base = `/api/v1/organizations/${lodge.id}/tourism`;
    const mine = (req: request.Test) => req.set('Authorization', lodge.owner);

    // The operator saves an offer but cannot publish or feature it: the platform reviews first.
    const slug = `warao-${randomUUID().slice(0, 8)}`;
    const offer = (
      await mine(http().post(base))
        .send(item(slug, { published: true, featured: true, position: 1 }))
        .expect(201)
    ).body as TourismItem;
    expect(offer).toMatchObject({
      published: false,
      featured: false,
      position: 100,
      operator: { id: lodge.id, name: 'Campamento Warao C.A.' },
    });
    await http().get(`/api/v1/tourism/${slug}`).expect(404);
    await mine(http().put(`${base}/${offer.id}`))
      .send(item(slug, { published: true, priceFrom: '30' }))
      .expect(200);
    expect(
      ((await mine(http().get(`${base}/${offer.id}`)).expect(200)).body as TourismItem).published,
    ).toBe(false);

    // Nobody else reaches it, and the platform's offers are not its own.
    await http()
      .get(`/api/v1/organizations/${other.id}/tourism/${offer.id}`)
      .set('Authorization', other.owner)
      .expect(404);
    await http().get(base).set('Authorization', other.owner).expect(404);
    const listed = (await mine(http().get(base)).expect(200)).body as TourismItem[];
    expect(listed.map((o) => o.id)).toEqual([offer.id]);

    // Staff publish it; the public sees who operates it.
    await http()
      .put(`/api/v1/admin/tourism/${offer.id}`)
      .set('Authorization', admin)
      .send(item(slug, { published: true }))
      .expect(200);
    expect(
      ((await http().get(`/api/v1/tourism/${slug}`).expect(200)).body as TourismItem).operator,
    ).toEqual({ id: lodge.id, name: 'Campamento Warao C.A.' });

    // Its departures; another operator cannot touch them.
    const departure = (
      await mine(http().post(`${base}/${offer.id}/departures`))
        .send({
          startsAt: new Date(Date.now() + 6 * 86_400_000).toISOString(),
          capacity: 4,
          price: '20',
          status: 'open',
        })
        .expect(201)
    ).body as TourismDeparture;
    await http()
      .post(`/api/v1/organizations/${other.id}/tourism/${offer.id}/departures`)
      .set('Authorization', other.owner)
      .send({ startsAt: departure.startsAt, capacity: 1, status: 'open' })
      .expect(404);
    await http()
      .delete(`/api/v1/organizations/${other.id}/tourism/departures/${departure.id}`)
      .set('Authorization', other.owner)
      .expect(404);

    // A traveler books and pays: the platform collects and the operator earns the rest.
    const ana = await signIn();
    await setOfficialRate(app);
    const booking = (
      await http()
        .post('/api/v1/me/tourism-bookings')
        .set('Authorization', ana)
        .send({
          departureId: departure.id,
          seats: 2,
          contactName: 'Ana Pérez',
          contactPhone: '04141234567',
        })
        .expect(201)
    ).body as TourismBooking;
    const payment = (
      await http()
        .post(`/api/v1/me/tourism-bookings/${booking.id}/payments`)
        .set('Authorization', ana)
        .send({ method: 'usdt' })
        .expect(201)
    ).body as Payment;
    await http()
      .post(`/api/v1/me/payments/${payment.id}/simulate`)
      .set('Authorization', ana)
      .send({})
      .expect(200);
    const entries = await app
      .get(DatabaseService)
      .db.select()
      .from(settlementEntries)
      .where(eq(settlementEntries.tourismBookingId, booking.id));
    expect(entries).toHaveLength(1);
    const [entry] = entries;
    expect(entry).toMatchObject({
      organizationId: lodge.id,
      kind: 'booking',
      collectedBy: 'platform',
      payee: 'organization',
      currency: 'USD',
      gross: '40.00',
      seats: 2,
    });
    expect(Number(entry!.commission) + Number(entry!.earned)).toBeCloseTo(40, 2);
    expect(Number(entry!.earned)).toBeGreaterThan(0);

    // It sees its travelers; the other operator does not.
    const travelers = (
      await mine(http().get(`${base}/departures/${departure.id}/bookings`)).expect(200)
    ).body as AdminTourismBooking[];
    expect(travelers.map((b) => b.id)).toEqual([booking.id]);
    await http()
      .get(`/api/v1/organizations/${other.id}/tourism/departures/${departure.id}/bookings`)
      .set('Authorization', other.owner)
      .expect(404);

    // Finance refunds half: the booking is cancelled, the money joins the refund queue and the
    // operator gives back the same share of what it earned (ADR-264).
    const finance = await signIn('finance');
    await http()
      .post(`/api/v1/admin/tourism-bookings/${booking.id}/refund`)
      .set('Authorization', ana)
      .send({ refundPercent: 50 })
      .expect(403);
    await http()
      .post(`/api/v1/admin/tourism-bookings/${booking.id}/refund`)
      .set('Authorization', finance)
      .send({ refundPercent: 101 })
      .expect(400);
    await http()
      .post(`/api/v1/admin/tourism-bookings/${booking.id}/refund`)
      .set('Authorization', finance)
      .send({ refundPercent: 50 })
      .expect(204);
    await http()
      .post(`/api/v1/admin/tourism-bookings/${booking.id}/refund`)
      .set('Authorization', finance)
      .send({ refundPercent: 50 })
      .expect(409);
    const after = await app
      .get(DatabaseService)
      .db.select()
      .from(settlementEntries)
      .where(eq(settlementEntries.tourismBookingId, booking.id));
    const reversal = after.find((e) => e.kind === 'cancellation');
    expect(reversal).toMatchObject({ gross: '-20.00', seats: -2, organizationId: lodge.id });
    const net = after.reduce((sum, e) => sum + Number(e.earned), 0);
    // The refund comes out of what the operator earned; the platform keeps its commission.
    expect(net).toBeCloseTo(Number(entry!.earned) - 20, 2);
    const queue = (
      await http().get('/api/v1/admin/refunds').set('Authorization', finance).expect(200)
    ).body as { paymentId: string; tourismBookingId: string | null; bookingCode: string }[];
    const due = queue.find((r) => r.tourismBookingId === booking.id);
    expect(due).toMatchObject({ paymentId: payment.id, bookingCode: booking.code });
    await http()
      .post(`/api/v1/admin/refunds/${payment.id}`)
      .set('Authorization', finance)
      .send({ reference: `TUR-REF-${randomUUID().slice(0, 8)}` })
      .expect(204);
    expect(
      (
        (await http().get('/api/v1/me/tourism-bookings').set('Authorization', ana).expect(200))
          .body as TourismBooking[]
      ).find((b) => b.id === booking.id)?.status,
    ).toBe('cancelled');

    // With a sale, the offer cannot be deleted; without, it can.
    await mine(http().delete(`${base}/${offer.id}`)).expect(409);
  });

  // A 1×1 PNG: the smallest real image.
  const PNG = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/iZk9HQAAAABJRU5ErkJggg==',
    'base64',
  );

  it('keeps uploaded photos in the gallery and serves them publicly (ADR-265)', async () => {
    const admin = await signIn('admin');
    const slug = `fotos-${randomUUID().slice(0, 8)}`;
    const offer = (
      await http()
        .post('/api/v1/admin/tourism')
        .set('Authorization', admin)
        .send(item(slug))
        .expect(201)
    ).body as TourismItem;
    const up = (file: Buffer, name: string) =>
      http()
        .post(`/api/v1/admin/tourism/${offer.id}/photos`)
        .set('Authorization', admin)
        .attach('file', file, name);
    await up(Buffer.from('no soy una imagen'), 'a.png').expect(400);
    const saved = (await up(PNG, 'a.png').expect(201)).body as TourismItem;
    expect(saved.gallery).toHaveLength(1);
    expect(saved.gallery[0]).toMatch(/^\/api\/v1\/tourism\/photos\/[0-9a-f-]{36}$/);
    const served = await http().get(saved.gallery[0]!).expect(200);
    expect(served.headers['content-type']).toBe('image/png');
    // Saving the offer again keeps the uploaded address (only http(s) and ours are allowed).
    const again = (
      await http()
        .put(`/api/v1/admin/tourism/${offer.id}`)
        .set('Authorization', admin)
        .send(item(slug, { gallery: [...saved.gallery, 'http://x.test/a.jpg', '/etc/passwd'] }))
        .expect(200)
    ).body as TourismItem;
    expect(again.gallery).toEqual(saved.gallery);
    await http()
      .post(`/api/v1/admin/tourism/${offer.id}/photos`)
      .attach('file', PNG, 'a.png')
      .expect(401);

    // Taking it out of the gallery deletes the photo (ADR-268).
    await http()
      .put(`/api/v1/admin/tourism/${offer.id}`)
      .set('Authorization', admin)
      .send(item(slug, { gallery: [] }))
      .expect(200);
    await http().get(saved.gallery[0]!).expect(404);
  });

  it('refunds some seats once, tells the traveler, and lets paid travelers review the trip (ADR-265)', async () => {
    const admin = await signIn('admin');
    const finance = await signIn('finance');
    const slug = `parcial-${randomUUID().slice(0, 8)}`;
    const offer = (
      await http()
        .post('/api/v1/admin/tourism')
        .set('Authorization', admin)
        .send(item(slug))
        .expect(201)
    ).body as TourismItem;
    const departure = (
      await http()
        .post(`/api/v1/admin/tourism/${offer.id}/departures`)
        .set('Authorization', admin)
        .send({
          startsAt: new Date(Date.now() + 4 * 86_400_000).toISOString(),
          capacity: 5,
          price: '20',
          status: 'open',
        })
        .expect(201)
    ).body as TourismDeparture;
    const rosa = await signIn();
    await setOfficialRate(app);
    const booking = (
      await http()
        .post('/api/v1/me/tourism-bookings')
        .set('Authorization', rosa)
        .send({
          departureId: departure.id,
          seats: 3,
          contactName: 'Rosa',
          contactPhone: '04141234567',
        })
        .expect(201)
    ).body as TourismBooking;
    const payment = (
      await http()
        .post(`/api/v1/me/tourism-bookings/${booking.id}/payments`)
        .set('Authorization', rosa)
        .send({ method: 'usdt' })
        .expect(201)
    ).body as Payment;
    await http()
      .post(`/api/v1/me/payments/${payment.id}/simulate`)
      .set('Authorization', rosa)
      .send({})
      .expect(200);

    // Too early to review; seats out of range are refused; then one seat goes back in full.
    await http()
      .post(`/api/v1/me/tourism-bookings/${booking.id}/review`)
      .set('Authorization', rosa)
      .send({ rating: 5 })
      .expect(409);
    const refund = (body: object) =>
      http()
        .post(`/api/v1/admin/tourism-bookings/${booking.id}/refund`)
        .set('Authorization', finance)
        .send(body);
    await refund({ refundPercent: 100, seats: 4 }).expect(400);
    await refund({ refundPercent: 100, seats: 1 }).expect(204);
    const mine = async () =>
      (
        await http()
          .get(`/api/v1/me/tourism-bookings/${booking.id}`)
          .set('Authorization', rosa)
          .expect(200)
      ).body as TourismBooking;
    expect(await mine()).toMatchObject({ status: 'confirmed', seats: 2, total: '40.00' });
    // The freed seat is on sale again, and the money (a third of the payment, one seat of three) is due back once.
    const left = (
      (await http().get(`/api/v1/tourism/${slug}/departures`).expect(200))
        .body as TourismDeparture[]
    )[0]!.available;
    expect(left).toBe(3);
    const queue = (
      await http().get('/api/v1/admin/refunds').set('Authorization', finance).expect(200)
    ).body as { paymentId: string; excess: boolean; refundAmount: string }[];
    expect(queue.find((r) => r.paymentId === payment.id)).toMatchObject({
      excess: true,
      refundAmount: '20.00',
    });
    // A second refund of the same booking is refused (it can happen once).
    await refund({ refundPercent: 100 }).expect(409);
    await refund({ refundPercent: 100, seats: 1 }).expect(409);

    // The trip happens; the traveler reviews it once and staff can hide the review.
    await app
      .get(DatabaseService)
      .db.update(tourismDepartures)
      .set({ startsAt: new Date(Date.now() - 86_400_000) })
      .where(eq(tourismDepartures.id, departure.id));
    expect((await mine()).canReview).toBe(true);
    const review = (body: object) =>
      http()
        .post(`/api/v1/me/tourism-bookings/${booking.id}/review`)
        .set('Authorization', rosa)
        .send(body);
    await review({ rating: 0 }).expect(400);
    await review({ rating: 6 }).expect(400);
    const reviewed = (await review({ rating: 4, comment: 'Muy buen paseo' }).expect(200))
      .body as TourismBooking;
    expect(reviewed).toMatchObject({
      canReview: false,
      review: { rating: 4, comment: 'Muy buen paseo' },
    });
    await review({ rating: 5 }).expect(409);
    const opinions = (await http().get(`/api/v1/tourism/${slug}/reviews`).expect(200))
      .body as TourismReviews;
    expect(opinions).toMatchObject({ average: 4, count: 1 });
    expect(opinions.reviews[0]!.comment).toBe('Muy buen paseo');
    const all = (
      await http()
        .get(`/api/v1/admin/tourism/${offer.id}/reviews`)
        .set('Authorization', admin)
        .expect(200)
    ).body as { id: string; bookingCode: string }[];
    expect(all[0]!.bookingCode).toBe(booking.code);
    // Staff answer in public; the traveler cannot, and an empty answer removes it.
    const reply = (text: string, who: string) =>
      http()
        .put(`/api/v1/admin/tourism/reviews/${all[0]!.id}/reply`)
        .set('Authorization', who)
        .send({ reply: text });
    await reply('Gracias', rosa).expect(403);
    await reply('Gracias por venir, Rosa.', admin).expect(204);
    expect(
      ((await http().get(`/api/v1/tourism/${slug}/reviews`).expect(200)).body as TourismReviews)
        .reviews[0]!.reply,
    ).toBe('Gracias por venir, Rosa.');
    // The traveler is told about the answer (once), not about its removal.
    await app.get(NotificationsService).settled();
    const told = () =>
      app
        .get(DatabaseService)
        .db.select({ kind: notifications.kind })
        .from(notifications)
        .where(
          and(
            eq(notifications.reference, booking.id),
            eq(notifications.kind, 'tourism_review_reply'),
          ),
        );
    expect(await told()).toHaveLength(1);
    await reply('Gracias por venir, Rosa.', admin).expect(204);
    await app.get(NotificationsService).settled();
    expect(await told()).toHaveLength(1);
    await reply('', admin).expect(204);
    expect(
      ((await http().get(`/api/v1/tourism/${slug}/reviews`).expect(200)).body as TourismReviews)
        .reviews[0]!.reply,
    ).toBeNull();
    await http()
      .post(`/api/v1/admin/tourism/reviews/${all[0]!.id}/hidden`)
      .set('Authorization', rosa)
      .send({ hidden: true })
      .expect(403);
    await http()
      .post(`/api/v1/admin/tourism/reviews/${all[0]!.id}/hidden`)
      .set('Authorization', admin)
      .send({ hidden: true })
      .expect(204);
    expect(
      (await http().get(`/api/v1/tourism/${slug}/reviews`).expect(200)).body as TourismReviews,
    ).toMatchObject({ average: null, count: 0 });
  });

  it('lets the traveler cancel a paid booking and refunds it by the hours left (ADR-267)', async () => {
    const admin = await signIn('admin');
    const slug = `viajero-${randomUUID().slice(0, 8)}`;
    const offer = (
      await http()
        .post('/api/v1/admin/tourism')
        .set('Authorization', admin)
        .send(item(slug))
        .expect(201)
    ).body as TourismItem;
    const departure = (
      await http()
        .post(`/api/v1/admin/tourism/${offer.id}/departures`)
        .set('Authorization', admin)
        .send({
          startsAt: new Date(Date.now() + 4 * 86_400_000).toISOString(),
          capacity: 6,
          price: '20',
          status: 'open',
        })
        .expect(201)
    ).body as TourismDeparture;
    await setOfficialRate(app);
    const paid = async (traveler: string) => {
      const booking = (
        await http()
          .post('/api/v1/me/tourism-bookings')
          .set('Authorization', traveler)
          .send({
            departureId: departure.id,
            seats: 2,
            contactName: 'Rosa',
            contactPhone: '04141234567',
          })
          .expect(201)
      ).body as TourismBooking;
      const payment = (
        await http()
          .post(`/api/v1/me/tourism-bookings/${booking.id}/payments`)
          .set('Authorization', traveler)
          .send({ method: 'usdt' })
          .expect(201)
      ).body as Payment;
      await http()
        .post(`/api/v1/me/payments/${payment.id}/simulate`)
        .set('Authorization', traveler)
        .send({})
        .expect(200);
      return booking;
    };
    const quote = async (traveler: string, id: string) =>
      (
        await http()
          .get(`/api/v1/me/tourism-bookings/${id}/cancellation`)
          .set('Authorization', traveler)
          .expect(200)
      ).body as TourismCancellationQuote;
    const setStart = (hours: number) =>
      app
        .get(DatabaseService)
        .db.update(tourismDepartures)
        .set({ startsAt: new Date(Date.now() + hours * 3_600_000) })
        .where(eq(tourismDepartures.id, departure.id));

    // 4 days before: everything back; someone else cannot see or cancel it.
    const rosa = await signIn();
    const first = await paid(rosa);
    expect(await quote(rosa, first.id)).toMatchObject({ cancellable: true, refundPercent: 100 });
    const stranger = await signIn();
    await http()
      .post(`/api/v1/me/tourism-bookings/${first.id}/cancel`)
      .set('Authorization', stranger)
      .expect(404);
    const done = (
      await http()
        .post(`/api/v1/me/tourism-bookings/${first.id}/cancel`)
        .set('Authorization', rosa)
        .expect(200)
    ).body as TourismBooking;
    expect(done.status).toBe('cancelled');
    expect(await quote(rosa, first.id)).toMatchObject({ cancellable: false });
    await http()
      .post(`/api/v1/me/tourism-bookings/${first.id}/cancel`)
      .set('Authorization', rosa)
      .expect(409);

    // 30 hours before: half back.
    const luis = await signIn();
    const second = await paid(luis);
    await setStart(30);
    const half = await quote(luis, second.id);
    expect(half).toMatchObject({ cancellable: true, refundPercent: 50 });
    expect(half.refund).not.toBeNull();
    await http()
      .post(`/api/v1/me/tourism-bookings/${second.id}/cancel`)
      .set('Authorization', luis)
      .expect(200);

    // 10 hours before: nothing back, but the seats are freed; after the departure, no cancelling.
    const ana = await signIn();
    const third = await paid(ana);
    await setStart(10);
    expect(await quote(ana, third.id)).toMatchObject({
      cancellable: true,
      refundPercent: 0,
      refund: null,
    });
    const late = await paid(await signIn());
    await setStart(-2);
    expect(await quote(ana, third.id)).toMatchObject({ cancellable: false });
    await http()
      .post(`/api/v1/me/tourism-bookings/${third.id}/cancel`)
      .set('Authorization', ana)
      .expect(409);
    expect(late.status).toBe('pending_payment');
  });
});
