import { randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import {
  todayInVenezuela,
  type AuthResponse,
  type MaintenanceItem,
  type MaintenanceOverview,
  type ProfitSummary,
} from '@vtp/shared-types';
import { and, eq } from 'drizzle-orm';
import request from 'supertest';
import { DatabaseService } from '../src/database/database.service.js';
import { DriverToolsService } from '../src/modules/driver-tools/driver-tools.service.js';
import { notifications } from '../src/modules/notifications/notifications.schema.js';
import { NotificationsService } from '../src/modules/notifications/notifications.service.js';

const expectDatabase = process.env.E2E_EXPECT_DATABASE === 'true';
const daysAgo = (days: number) => {
  const date = new Date(`${todayInVenezuela()}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() - days);
  return date.toISOString().slice(0, 10);
};

/** A driver's expenses and maintenance reminders (ADR-075). */
describe.runIf(expectDatabase)('Driver tools (e2e)', () => {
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

  const person = async (name: string) => {
    const res = (
      await http()
        .post('/api/v1/auth/register')
        .send({
          email: `tools-${name}-${run}@example.test`,
          password: 'una frase larga de prueba',
          firstName: name,
          lastName: 'Prueba',
          client: 'transport',
          acceptTerms: true,
        })
        .expect(201)
    ).body as AuthResponse;
    return { auth: `Bearer ${res.tokens.accessToken}`, user: res.user };
  };

  it('adds up expenses by kind and currency, privately', async () => {
    const driver = await person('conductor');
    const other = await person('otro');
    const add = (body: object, auth = driver.auth) =>
      http().post('/api/v1/me/expenses').set('Authorization', auth).send(body);
    await add({ kind: 'fuel', amount: '10.50', currency: 'USD' }).expect(201);
    await add({ kind: 'fuel', amount: '4.50', currency: 'USD', note: 'Cola larga' }).expect(201);
    await add({ kind: 'food', amount: '300', currency: 'VES' }).expect(201);
    await add({ kind: 'fuel', amount: '0', currency: 'USD' }).expect(400);
    await add({ kind: 'fuel', amount: '1', currency: 'USD', spentOn: '2999-01-01' }).expect(400);
    await add({ kind: 'oops', amount: '1', currency: 'USD' }).expect(400);

    const profit = (
      await http().get('/api/v1/me/profit').set('Authorization', driver.auth).expect(200)
    ).body as ProfitSummary;
    expect(profit.byCurrency).toEqual([
      {
        currency: 'USD',
        appEarned: '0.00',
        cash: '0.00',
        own: '0.00',
        expenses: '15.00',
        net: '-15.00',
      },
      {
        currency: 'VES',
        appEarned: '0.00',
        cash: '0.00',
        own: '0.00',
        expenses: '300.00',
        net: '-300.00',
      },
    ]);
    expect(profit.expensesByKind).toEqual([
      { kind: 'food', currency: 'VES', amount: '300.00' },
      { kind: 'fuel', currency: 'USD', amount: '15.00' },
    ]);
    expect(profit.expenses).toHaveLength(3);

    // --- Rides done outside the platform (ADR-198): any service, any payment method, private to
    // the driver, one ride however many times the phone sends it, and in their profit.
    const clientId = randomUUID();
    const ownRide = (body: object, who = driver) =>
      http().post('/api/v1/me/own-rides').set('Authorization', who.auth).send(body);
    const first = (
      await ownRide({
        clientId,
        mode: 'taxi',
        amount: '8.00',
        currency: 'USD',
        paymentMethod: 'cash',
        passengers: 2,
      }).expect(200)
    ).body as { id: string };
    const again = (
      await ownRide({
        clientId,
        mode: 'taxi',
        amount: '8.00',
        currency: 'USD',
        paymentMethod: 'cash',
        passengers: 2,
      }).expect(200)
    ).body as { id: string };
    expect(again.id).toBe(first.id);
    await ownRide({
      clientId: randomUUID(),
      mode: 'bus',
      amount: '400',
      currency: 'VES',
      paymentMethod: 'pago_movil',
    }).expect(200);
    await ownRide({
      clientId: randomUUID(),
      mode: 'moto',
      amount: '0',
      currency: 'USD',
      paymentMethod: 'cash',
    }).expect(400);
    await ownRide({
      clientId: randomUUID(),
      mode: 'boat',
      amount: '1',
      currency: 'USD',
      paymentMethod: 'cash',
    }).expect(400);
    await ownRide({
      clientId: randomUUID(),
      mode: 'taxi',
      amount: '1',
      currency: 'USD',
      paymentMethod: 'cheque',
    }).expect(400);
    await ownRide({
      clientId: randomUUID(),
      mode: 'taxi',
      amount: '1',
      currency: 'USD',
      paymentMethod: 'cash',
      occurredOn: '2999-01-01',
    }).expect(400);
    const withOwn = (
      await http().get('/api/v1/me/profit').set('Authorization', driver.auth).expect(200)
    ).body as ProfitSummary;
    expect(withOwn.byCurrency).toEqual([
      expect.objectContaining({ currency: 'USD', own: '8.00', net: '-7.00' }),
      expect.objectContaining({ currency: 'VES', own: '400.00', net: '100.00' }),
    ]);
    expect(withOwn.ownByMethod).toEqual([
      { method: 'cash', currency: 'USD', count: 1, amount: '8.00' },
      { method: 'pago_movil', currency: 'VES', count: 1, amount: '400.00' },
    ]);
    expect(withOwn.ownRides).toHaveLength(2);
    // The chart's days add up to the totals: income of the day and its expenses, per currency.
    const sumDays = (currency: string, field: 'income' | 'expenses') =>
      withOwn.byDay
        .filter((day) => day.currency === currency)
        .reduce((sum, day) => sum + Number(day[field]), 0);
    for (const figures of withOwn.byCurrency) {
      expect(sumDays(figures.currency, 'income')).toBeCloseTo(
        Number(figures.appEarned) + Number(figures.cash) + Number(figures.own),
        2,
      );
      expect(sumDays(figures.currency, 'expenses')).toBeCloseTo(Number(figures.expenses), 2);
    }
    // Nobody else sees them or voids them; voiding takes it out, and a resend does not bring it back.
    expect(
      (
        (await http().get('/api/v1/me/profit').set('Authorization', other.auth).expect(200))
          .body as ProfitSummary
      ).ownRides,
    ).toEqual([]);
    await http()
      .delete(`/api/v1/me/own-rides/${first.id}`)
      .set('Authorization', other.auth)
      .expect(404);
    await http()
      .delete(`/api/v1/me/own-rides/${first.id}`)
      .set('Authorization', driver.auth)
      .expect(204);
    await http()
      .delete(`/api/v1/me/own-rides/${first.id}`)
      .set('Authorization', driver.auth)
      .expect(404);
    await ownRide({
      clientId,
      mode: 'taxi',
      amount: '8.00',
      currency: 'USD',
      paymentMethod: 'cash',
    }).expect(200);
    expect(
      (
        (await http().get('/api/v1/me/profit').set('Authorization', driver.auth).expect(200))
          .body as ProfitSummary
      ).ownRides,
    ).toHaveLength(1);

    // Nobody else sees them, and a range outside them is empty.
    const theirs = (
      await http().get('/api/v1/me/profit').set('Authorization', other.auth).expect(200)
    ).body as ProfitSummary;
    expect(theirs.byCurrency).toEqual([]);
    const old = (
      await http()
        .get('/api/v1/me/profit')
        .query({ from: daysAgo(60), to: daysAgo(40) })
        .set('Authorization', driver.auth)
        .expect(200)
    ).body as ProfitSummary;
    expect(old.byCurrency).toEqual([]);
    await http()
      .get('/api/v1/me/profit')
      .query({ from: '2026-02-30' })
      .set('Authorization', driver.auth)
      .expect(400);
  });

  it('suggests parts by vehicle and lets the driver change how often a reminder comes', async () => {
    const driver = await person('lanchero');
    const other = await person('vecino');
    const create = (body: object) =>
      http().post('/api/v1/me/maintenance').set('Authorization', driver.auth).send(body);
    const patch = (id: string, body: object, who = driver) =>
      http().patch(`/api/v1/me/maintenance/${id}`).set('Authorization', who.auth).send(body);

    // Parts of a motorbike and of a boat are kinds of their own; a boat counts days only.
    const chain = (await create({ kind: 'chain' }).expect(201)).body as MaintenanceItem;
    expect(chain).toMatchObject({ name: 'Cadena', everyDays: 90, everyKm: 3000 });
    const propeller = (await create({ kind: 'propeller', everyDays: 90 }).expect(201))
      .body as MaintenanceItem;
    expect(propeller).toMatchObject({ name: 'Hélice y eje', everyDays: 90, everyKm: null });

    // Change one interval, keep the other; an empty body changes nothing.
    const longer = (await patch(chain.id, { everyDays: 120 }).expect(200)).body as MaintenanceItem;
    expect(longer).toMatchObject({ everyDays: 120, everyKm: 3000 });
    const same = (await patch(chain.id, {}).expect(200)).body as MaintenanceItem;
    expect(same).toMatchObject({ everyDays: 120, everyKm: 3000 });

    // null clears one interval, but one must remain; values are whole and positive.
    const daysOnly = (await patch(chain.id, { everyKm: null }).expect(200)).body as MaintenanceItem;
    expect(daysOnly).toMatchObject({ everyDays: 120, everyKm: null });
    await patch(chain.id, { everyDays: null }).expect(400);
    await patch(chain.id, { everyDays: 0 }).expect(400);
    await patch(chain.id, { everyKm: 1.5 }).expect(400);

    // Only the owner can change it.
    await patch(chain.id, { everyDays: 30 }, other).expect(404);
    await patch('00000000-0000-4000-8000-000000000000', { everyDays: 30 }).expect(404);
  });

  it('reminds once when maintenance is soon due or overdue, and again after it is done', async () => {
    const driver = await person('mecanico');
    const db = app.get(DatabaseService).db;
    const create = (body: object) =>
      http().post('/api/v1/me/maintenance').set('Authorization', driver.auth).send(body);
    const overview = async () =>
      (await http().get('/api/v1/me/maintenance').set('Authorization', driver.auth).expect(200))
        .body as MaintenanceOverview;

    await create({ kind: 'other' }).expect(400); // needs a name and an interval
    await create({ kind: 'oil', everyDays: 0 }).expect(400);
    // Oil: defaults (120 days, 5,000 km), last done 118 days ago: due in 2 days.
    const oil = (
      await create({ kind: 'oil', lastDoneOn: daysAgo(118), lastDoneKm: 40000 }).expect(201)
    ).body as MaintenanceItem;
    expect(oil).toMatchObject({
      name: 'Cambio de aceite',
      everyDays: 120,
      everyKm: 5000,
      status: 'soon',
      daysLeft: 2,
    });
    // Tyres: done today, far from due.
    const tires = (await create({ kind: 'tires' }).expect(201)).body as MaintenanceItem;
    expect(tires.status).toBe('ok');

    // The kilometres count once the driver types the odometer.
    await http()
      .put('/api/v1/me/odometer')
      .set('Authorization', driver.auth)
      .send({ km: -1 })
      .expect(400);
    const read = (
      await http()
        .put('/api/v1/me/odometer')
        .set('Authorization', driver.auth)
        .send({ km: 45100 })
        .expect(200)
    ).body as MaintenanceOverview;
    expect(read.odometerKm).toBe(45100);
    expect(read.items[0]).toMatchObject({ id: oil.id, status: 'overdue', kmLeft: -100 });

    const heard = async () => {
      await app.get(NotificationsService).settled();
      return (
        await db
          .select({ id: notifications.id })
          .from(notifications)
          .where(
            and(
              eq(notifications.userId, driver.user.id),
              eq(notifications.kind, 'maintenance_due'),
              eq(notifications.channel, 'push'),
            ),
          )
      ).length;
    };
    // Reminders go to the phone: register one.
    await http()
      .post('/api/v1/me/push-devices')
      .set('Authorization', driver.auth)
      .send({
        token: `ExponentPushToken[tools${run}]`,
        app: 'transport',
        platform: 'android',
        locale: 'es',
      })
      .expect(204);
    const sweeper = app.get(DriverToolsService);
    expect(await sweeper.sweep()).toBeGreaterThanOrEqual(1);
    expect(await heard()).toBe(1);
    expect(await sweeper.sweep()).toBe(0); // once per stage
    expect(await heard()).toBe(1);

    // Done again: the clock restarts, and nothing is due.
    const done = (
      await http()
        .post(`/api/v1/me/maintenance/${oil.id}/done`)
        .set('Authorization', driver.auth)
        .send({ km: 45150 })
        .expect(200)
    ).body as MaintenanceItem;
    expect(done).toMatchObject({ status: 'ok', lastDoneKm: 45150, dueKm: 50150 });
    expect(await sweeper.sweep()).toBe(0);

    // Private: someone else cannot touch it.
    const other = await person('otro-mecanico');
    await http()
      .post(`/api/v1/me/maintenance/${oil.id}/done`)
      .set('Authorization', other.auth)
      .send({})
      .expect(404);
    await http()
      .delete(`/api/v1/me/maintenance/${oil.id}`)
      .set('Authorization', other.auth)
      .expect(404);
    await http()
      .delete(`/api/v1/me/maintenance/${oil.id}`)
      .set('Authorization', driver.auth)
      .expect(204);
    expect((await overview()).items.map((i) => i.id)).toEqual([tires.id]);
  });
});
