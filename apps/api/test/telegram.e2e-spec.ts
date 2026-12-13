import { randomInt, randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import type {
  AuthResponse,
  FleetVehicle,
  OperatingZone,
  OtpChallengeResponse,
  Stop,
  TelegramLink,
  TelegramStatus,
} from '@vtp/shared-types';
import { eq } from 'drizzle-orm';
import request from 'supertest';
import { DatabaseService } from '../src/database/database.service.js';
import { users } from '../src/modules/identity/identity.schema.js';
import type { OtpMessage, OtpSender } from '../src/modules/identity/otp/otp-sender.js';
import { NotificationsService } from '../src/modules/notifications/notifications.service.js';
import { taxiRides } from '../src/modules/taxi/taxi.schema.js';
import { ConsoleTelegramSender, telegramAsText } from '../src/modules/telegram/telegram-sender.js';
import { telegramChats } from '../src/modules/telegram/telegram.schema.js';

const expectDatabase = process.env.E2E_EXPECT_DATABASE === 'true';
const SECRET = 'telegram-test-secret-1234';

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

/** Connecting Telegram, the passenger's moto request, and the driver taking it (ADR-086). */
describe.runIf(expectDatabase)('Telegram (e2e)', () => {
  let app: NestExpressApplication;
  const otp = new CapturingOtpSender();
  const telegram = new ConsoleTelegramSender();
  const http = () => request(app.getHttpServer());
  const run = randomUUID().slice(0, 8);
  let updateId = Date.now();

  beforeAll(async () => {
    process.env.AUTH_RATE_LIMIT_MAX = '1000';
    process.env.RATE_LIMIT_MAX = '10000';
    process.env.OTP_RESEND_SECONDS = '0';
    process.env.OTP_MAX_PER_HOUR = '100';
    process.env.TELEGRAM_DELIVERY = 'console';
    process.env.TELEGRAM_WEBHOOK_SECRET = SECRET;
    process.env.TELEGRAM_BOT_USERNAME = 'vtp_test_bot';
    process.env.PUBLIC_WEB_URL = 'https://example.test';
    const { AppModule } = await import('../src/app.module.js');
    const { configureApp } = await import('../src/app.setup.js');
    const { OTP_SENDER } = await import('../src/modules/identity/otp/otp-sender.js');
    const { TELEGRAM_SENDER } = await import('../src/modules/telegram/telegram-sender.js');
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(OTP_SENDER)
      .useValue(otp)
      .overrideProvider(TELEGRAM_SENDER)
      .useValue(telegram)
      .compile();
    app = moduleRef.createNestApplication<NestExpressApplication>({ rawBody: true });
    configureApp(app);
    await app.init();
  });

  afterAll(async () => {
    delete process.env.TELEGRAM_DELIVERY;
    await app?.close();
  });

  const signIn = async (role?: 'admin') => {
    const email = `tg-e2e-${randomUUID()}@example.com`;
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
    return { auth: `Bearer ${res.tokens.accessToken}`, user: res.user };
  };

  const post = (update: Record<string, unknown>, secret: string | null = SECRET) => {
    const req = http().post('/api/v1/telegram/webhook');
    if (secret) req.set('x-telegram-bot-api-secret-token', secret);
    return req.send({ update_id: ++updateId, ...update });
  };
  const from = { id: 1, is_bot: false, first_name: 'Carmen', language_code: 'es' };
  const say = (chatId: number, text: string) =>
    post({ message: { message_id: 1, from, chat: { id: chatId, type: 'private' }, text } }).expect(
      200,
    );
  const tap = (chatId: number, data: string) =>
    post({
      callback_query: {
        id: randomUUID(),
        from,
        data,
        message: { message_id: 1, chat: { id: chatId, type: 'private' } },
      },
    }).expect(200);
  const repliesTo = (chatId: number) => telegram.sent.filter((m) => m.chatId === String(chatId));
  const last = (chatId: number) => telegramAsText(repliesTo(chatId).at(-1)!.message);
  const codeOf = (link: TelegramLink) => /start=(.+)$/.exec(link.url)![1]!;

  it(
    'connects chats with one-time codes, asks for a moto step by step and lets the driver take it',
    { timeout: 60_000 },
    async () => {
      const db = app.get(DatabaseService).db;

      // --- The webhook needs Telegram's secret; a stranger's chat is told how to connect.
      await post(
        { message: { message_id: 1, from, chat: { id: 1, type: 'private' }, text: 'hi' } },
        null,
      ).expect(403);
      await post(
        { message: { message_id: 1, from, chat: { id: 1, type: 'private' }, text: 'hi' } },
        'wrong-secret-0000000',
      ).expect(403);
      const stranger = randomInt(10_000_000, 99_999_999);
      await say(stranger, 'hola');
      expect(last(stranger)).toMatch(/todavía no está conectada/);

      // --- A zone with two stops and a moto line that rides between them.
      const admin = await signIn('admin');
      const stop = async (name: string) =>
        (
          await http()
            .post('/api/v1/admin/stops')
            .set('Authorization', admin.auth)
            .send({ name: `${name} ${run}`, kind: 'stop', city: 'San Félix', state: 'Bolívar' })
            .expect(201)
        ).body as Stop;
      const a = await stop('TG Plaza');
      const b = await stop('TG Hospital');
      const zone = (
        await http()
          .post('/api/v1/admin/zones')
          .set('Authorization', admin.auth)
          .send({ name: `TG ${run}`, slug: `tg-${run}`, status: 'active' })
          .expect(201)
      ).body as OperatingZone;
      for (const s of [a, b]) {
        await http()
          .patch(`/api/v1/admin/stops/${s.id}`)
          .set('Authorization', admin.auth)
          .send({ zoneId: zone.id })
          .expect(200);
      }
      const owner = await signIn();
      const { organization } = (
        await http()
          .post('/api/v1/organizations')
          .set('Authorization', owner.auth)
          .send({
            type: 'moto_line',
            legalName: `Mototaxis TG ${run}`,
            rif: `J-${randomInt(10_000_000, 99_999_999)}-${randomInt(0, 9)}`,
          })
          .expect(201)
      ).body as { organization: { id: string } };
      await http()
        .post(`/api/v1/admin/organizations/${organization.id}/review`)
        .set('Authorization', admin.auth)
        .send({ decision: 'approve' })
        .expect(200);
      const url = `/api/v1/organizations/${organization.id}`;
      const moto = (
        await http()
          .post(`${url}/vehicles`)
          .set('Authorization', owner.auth)
          .send({ plate: `TG${randomInt(100, 999)}AB` })
          .expect(201)
      ).body as FleetVehicle;
      await http()
        .put(`${url}/vehicles/${moto.id}/documents/insurance`)
        .set('Authorization', owner.auth)
        .send({ number: 'RCV-1', expiresOn: '2035-01-01' })
        .expect(200);
      await http()
        .put(`${url}/taxi/stretch-fares`)
        .set('Authorization', owner.auth)
        .send({
          fares: [{ stopIds: [a.id, b.id], mode: 'motorcycle', amount: '2', currency: 'USD' }],
        })
        .expect(200);

      // --- Connecting: a link, one use, a status, and the old code stops working.
      const passenger = await signIn();
      const status = () =>
        http()
          .get('/api/v1/me/telegram')
          .query({ app: 'passenger' })
          .set('Authorization', passenger.auth)
          .expect(200);
      expect((await status()).body).toMatchObject({ enabled: true, linked: false });
      const link = (
        await http()
          .post('/api/v1/me/telegram/link')
          .set('Authorization', passenger.auth)
          .send({ app: 'passenger' })
          .expect(201)
      ).body as TelegramLink;
      expect(link.url).toMatch(/^https:\/\/t\.me\/vtp_test_bot\?start=[A-Za-z0-9_-]{20,}$/);
      const passengerChat = randomInt(10_000_000, 99_999_999);
      await say(passengerChat, `/start ${codeOf(link)}`);
      expect(last(passengerChat)).toMatch(/Telegram quedó conectado.*Pedir taxi o moto/s);
      expect(((await status()).body as TelegramStatus).linked).toBe(true);
      const other = randomInt(10_000_000, 99_999_999);
      await say(other, `/start ${codeOf(link)}`);
      expect(last(other)).toMatch(/ya no sirve/);
      await say(other, '/start not-a-real-code-1234567890');
      expect(last(other)).toMatch(/ya no sirve/);

      // --- The driver connects the transport app and goes online from the chat.
      const link2 = (
        await http()
          .post('/api/v1/me/telegram/link')
          .set('Authorization', owner.auth)
          .send({ app: 'transport' })
          .expect(201)
      ).body as TelegramLink;
      const driverChat = randomInt(10_000_000, 99_999_999);
      await say(driverChat, `/start ${codeOf(link2)}`);
      expect(last(driverChat)).toMatch(/Pedidos abiertos/);
      await tap(driverChat, 'd:online');
      expect(last(driverChat)).toMatch(/en línea/);

      // --- The passenger's moto: price first, address, confirm.
      await tap(passengerChat, 'p:taxi');
      // Other zones in a shared database may offer taxis too: then the bot asks which.
      if (/En qué quieres ir/.test(last(passengerChat)))
        await tap(passengerChat, 'p:mode:motorcycle');
      expect(last(passengerChat)).toMatch(/Desde qué parada/);
      await tap(passengerChat, `p:from:${a.id}`);
      expect(last(passengerChat)).toMatch(new RegExp(`${b.name}.*US\\$ 2,00`));
      await tap(passengerChat, `p:to:${b.id}`);
      expect(last(passengerChat)).toMatch(/Dónde te buscamos/);
      await say(passengerChat, 'ab');
      expect(last(passengerChat)).toMatch(/Escribe la calle/);
      await say(passengerChat, 'Calle Bolívar, frente a la plaza');
      expect(last(passengerChat)).toMatch(/Revisa tu pedido.*US\$ 2,00/s);
      await tap(passengerChat, 'p:yes');
      expect(last(passengerChat)).toMatch(/ya lo pedí/);
      const [ride] = await db
        .select()
        .from(taxiRides)
        .where(eq(taxiRides.passengerUserId, passenger.user.id));
      expect(ride).toMatchObject({ status: 'requested', mode: 'motorcycle', passengers: 1 });

      // --- The driver gets the alert with an Accept button and takes the ride.
      await app.get(NotificationsService).settled();
      const alert = repliesTo(driverChat).find((m) =>
        m.message.buttons?.flat().some((btn) => btn.data === `accept:${ride!.id}`),
      );
      expect(alert).toBeDefined();
      await tap(driverChat, `accept:${ride!.id}`);
      expect(last(driverChat)).toMatch(/Es tuyo/);
      const [taken] = await db.select().from(taxiRides).where(eq(taxiRides.id, ride!.id));
      expect(taken!.status).toBe('accepted');
      // Tapping the same button again (or Telegram resending it) changes nothing.
      await tap(driverChat, `accept:${ride!.id}`);
      expect(last(driverChat)).toMatch(/No se pudo/);

      // --- The passenger is told, sees the ride and the driver finishes it.
      await app.get(NotificationsService).settled();
      expect(
        repliesTo(passengerChat).some((m) => /camino|accepted|tomó|aceptó/i.test(m.message.text)),
      ).toBe(true);
      await tap(passengerChat, 'p:mine');
      expect(last(passengerChat)).toMatch(/va en camino/);
      await tap(driverChat, 'd:current');
      expect(last(driverChat)).toMatch(/Recogí al pasajero/);
      await tap(driverChat, `d:pickup:${ride!.id}`);
      await tap(driverChat, `d:complete:${ride!.id}`);
      const [done] = await db.select().from(taxiRides).where(eq(taxiRides.id, ride!.id));
      expect(done!.status).toBe('completed');

      // --- The finished ride asks for stars, and tapping them rates it.
      await app.get(NotificationsService).settled();
      const prompt = repliesTo(passengerChat).findLast((m) =>
        m.message.buttons?.flat().some((btn) => btn.data === `p:rate:${ride!.id}:4`),
      );
      expect(prompt).toBeDefined();
      await tap(passengerChat, `p:rate:${ride!.id}:4`);
      expect(last(passengerChat)).toMatch(/Gracias por calificar/);
      const [rated] = await db.select().from(taxiRides).where(eq(taxiRides.id, ride!.id));
      expect(rated!.rating).toBe(4);

      // --- Tickets and the booking link.
      await tap(passengerChat, 'p:tickets');
      expect(last(passengerChat)).toMatch(/no tienes boletos próximos/i);
      await tap(passengerChat, 'p:book');
      expect(last(passengerChat)).toMatch(/¿Desde dónde sales\?/);
      await tap(passengerChat, 'menu');

      // --- A second ride: the driver cannot report a no-show at once, and can give it back.
      await tap(passengerChat, 'p:taxi');
      if (/En qué quieres ir/.test(last(passengerChat)))
        await tap(passengerChat, 'p:mode:motorcycle');
      await tap(passengerChat, `p:from:${b.id}`);
      await tap(passengerChat, `p:to:${a.id}`);
      await say(passengerChat, 'Avenida Táchira, casa azul');
      await tap(passengerChat, 'p:yes');
      const second = (
        await db.select().from(taxiRides).where(eq(taxiRides.passengerUserId, passenger.user.id))
      ).find((r) => r.status === 'requested')!;
      await tap(driverChat, `accept:${second.id}`);
      await tap(driverChat, 'd:current');
      const buttons = repliesTo(driverChat).at(-1)!.message.buttons!.flat();
      expect(buttons.map((btn) => btn.data)).toEqual(
        expect.arrayContaining([
          `d:pickup:${second.id}`,
          `d:no_show:${second.id}`,
          `d:release:${second.id}`,
        ]),
      );
      await tap(driverChat, `d:no_show:${second.id}`);
      expect(last(driverChat)).toMatch(/No se pudo/);
      await tap(driverChat, `d:release:${second.id}`);
      expect(last(driverChat)).toMatch(/Devolviste el viaje/);
      const [back] = await db.select().from(taxiRides).where(eq(taxiRides.id, second.id));
      expect(back!.status).toBe('requested');
      await tap(passengerChat, `p:cancel:${second.id}`);
      expect(last(passengerChat)).toMatch(/Viaje cancelado/);

      // --- Disconnecting forgets the chat; blocking the bot does the same on the next alert.
      await tap(passengerChat, 'x:unlink');
      expect(((await status()).body as TelegramStatus).linked).toBe(false);
      expect(
        await db
          .select()
          .from(telegramChats)
          .where(eq(telegramChats.chatId, String(passengerChat))),
      ).toHaveLength(0);
      await say(passengerChat, 'hola');
      expect(last(passengerChat)).toMatch(/todavía no está conectada/);
    },
  );

  it('lets a stranger start as a guest and asks for an account to book buses', async () => {
    const db = app.get(DatabaseService).db;
    const chat = randomInt(100_000_000, 999_999_999);
    await say(chat, '/start');
    expect(last(chat)).toMatch(/sin crear una cuenta/);
    const [row] = await db
      .select()
      .from(telegramChats)
      .where(eq(telegramChats.chatId, String(chat)));
    expect(row?.app).toBe('passenger');
    const [guest] = await db.select().from(users).where(eq(users.id, row!.userId));
    expect(guest?.guest).toBe(true);
    await say(chat, '/start');
    expect(
      await db
        .select()
        .from(telegramChats)
        .where(eq(telegramChats.chatId, String(chat))),
    ).toHaveLength(1);
    await tap(chat, 'p:book');
    expect(last(chat)).toMatch(/cuenta/);
  });
});
