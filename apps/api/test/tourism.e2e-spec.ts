import { randomUUID } from 'node:crypto';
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
} from '@vtp/shared-types';
import { eq } from 'drizzle-orm';
import request from 'supertest';
import { setOfficialRate } from './support/official-rate.js';
import { DatabaseService } from '../src/database/database.service.js';
import { users } from '../src/modules/identity/identity.schema.js';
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
    for (const path of ['routes', 'companies', 'destinations']) {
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
    // A paid booking is not cancelled here, and its departure cannot shrink below what is sold.
    await http()
      .post(`/api/v1/me/tourism-bookings/${held.id}/cancel`)
      .set('Authorization', ana)
      .expect(409);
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
});
