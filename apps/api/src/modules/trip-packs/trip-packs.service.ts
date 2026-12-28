import type { HistoryPageQuery } from '../../common/pagination.dto.js';
import { randomInt } from 'node:crypto';
import { HttpStatus, Injectable } from '@nestjs/common';
import {
  DEFAULT_TRIP_PACK_VALIDITY_DAYS,
  TRIP_PACK_LIMITS,
  longDate,
  toNetworkIso,
  tripPackExtensionProblem,
  unitPriceOf,
  type AdminTripPackLookup,
  type ExtendTripPackRequest,
  type StopSummary,
  type TripPack,
  type TripPackProduct,
  type TripPackProductInput,
} from '@vtp/shared-types';
import { and, asc, count, desc, eq, gt, gte, inArray, lt, sql } from 'drizzle-orm';
import { ApiException } from '../../common/errors/api.exception.js';
import {
  DatabaseService,
  type Database,
  type Transaction,
} from '../../database/database.service.js';
import { AuditService } from '../audit/audit.service.js';
import { users } from '../identity/identity.schema.js';
import type { Authenticated, RequestMeta } from '../identity/sessions.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { operatingZones, stops as stopsTable } from '../network/network.schema.js';
import { StopsService } from '../network/stops.service.js';
import { currentPayment, toPayment } from '../payments/payment-view.js';
import { payments } from '../payments/payments.schema.js';
import {
  tripPackProducts,
  tripPacks,
  type TripPackProductRow,
  type TripPackRow,
} from './trip-packs.schema.js';

const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;

const invalid = (message: string) =>
  new ApiException('VALIDATION_FAILED', message, HttpStatus.BAD_REQUEST);
const notFound = (message: string) => new ApiException('NOT_FOUND', message, HttpStatus.NOT_FOUND);

/**
 * Trip packs (ADR-028): the platform's catalog, and the packs passengers buy. Paying them goes
 * through `PaymentsService`, which calls `activate` when the money arrives.
 */
@Injectable()
export class TripPacksService {
  constructor(
    private readonly database: DatabaseService,
    private readonly audit: AuditService,
    private readonly stops: StopsService,
    private readonly notifications: NotificationsService,
  ) {}

  // --- Catalog -----------------------------------------------------------------------------

  /** Products on sale in the active zones (public). */
  async onSale(zoneId?: string): Promise<TripPackProduct[]> {
    // Only in zones that sell (ADR-028): coming soon and paused zones show nothing.
    const open = new Set(
      (
        await this.database.db
          .select({ id: operatingZones.id })
          .from(operatingZones)
          .where(eq(operatingZones.status, 'active'))
      ).map((z) => z.id),
    );
    const products = await this.products(true);
    return products.filter((p) => open.has(p.zone.id) && (!zoneId || p.zone.id === zoneId));
  }

  /** Every product (platform admins). */
  catalog(): Promise<TripPackProduct[]> {
    return this.products(false);
  }

  async createProduct(
    input: TripPackProductInput,
    auth: Authenticated,
    meta: RequestMeta,
  ): Promise<TripPackProduct> {
    const values = await this.productValues(input);
    const [row] = await this.database.db
      .insert(tripPackProducts)
      .values({ ...values, updatedByUserId: auth.user.id })
      .returning();
    await this.recordProduct('trip_pack_product.created', row!, auth, meta);
    return this.product(row!.id);
  }

  /** Changes apply to future purchases only: bought packs keep their own terms. */
  async updateProduct(
    productId: string,
    input: Partial<TripPackProductInput>,
    auth: Authenticated,
    meta: RequestMeta,
  ): Promise<TripPackProduct> {
    const [current] = await this.database.db
      .select()
      .from(tripPackProducts)
      .where(eq(tripPackProducts.id, productId));
    if (!current) throw notFound('Product not found');
    const values = await this.productValues({
      zoneId: input.zoneId ?? current.zoneId,
      stopIds: input.stopIds ?? [current.stopAId, current.stopBId],
      mode: input.mode ?? current.mode,
      trips: input.trips ?? current.trips,
      price: input.price ?? current.price,
      currency: input.currency ?? current.currency,
      validityDays: input.validityDays ?? current.validityDays,
      maxFare: input.maxFare === undefined ? current.maxFare : input.maxFare,
      active: input.active ?? current.active,
    });
    await this.database.db
      .update(tripPackProducts)
      .set({ ...values, updatedByUserId: auth.user.id, updatedAt: new Date() })
      .where(eq(tripPackProducts.id, productId));
    await this.recordProduct('trip_pack_product.updated', current, auth, meta, {
      changed: Object.keys(input),
    });
    return this.product(productId);
  }

  // --- Packs ---------------------------------------------------------------------------------

  /** Buys a pack: it waits `TRIP_PACK_LIMITS.paymentHours` for its payment. */
  async buy(auth: Authenticated, productId: string, meta: RequestMeta): Promise<TripPack> {
    const [product] = (await this.onSale()).filter((p) => p.id === productId);
    if (!product) {
      throw ApiException.conflict('This trip pack is not for sale', 'TRIP_PACK_NOT_FOR_SALE');
    }
    await this.sweep();
    const [unpaid] = await this.database.db
      .select({ n: count() })
      .from(tripPacks)
      .where(and(eq(tripPacks.userId, auth.user.id), eq(tripPacks.status, 'pending_payment')));
    if ((unpaid?.n ?? 0) >= TRIP_PACK_LIMITS.maxUnpaid) {
      throw ApiException.conflict(
        'You already have trip packs waiting for payment',
        'TRIP_PACK_UNPAID_LIMIT',
      );
    }
    let row: TripPackRow | undefined;
    for (let attempt = 0; !row && attempt < 3; attempt++) {
      [row] = await this.database.db
        .insert(tripPacks)
        .values({
          code: `PAQ-${randomCode(6)}`,
          userId: auth.user.id,
          productId: product.id,
          zoneId: product.zone.id,
          stopAId: product.stops[0].id,
          stopBId: product.stops[1].id,
          mode: product.mode,
          trips: product.trips,
          remaining: product.trips,
          price: product.price,
          currency: product.currency,
          unitPrice: product.unitPrice,
          validityDays: product.validityDays,
          maxFare: product.maxFare,
          paymentDueAt: new Date(Date.now() + TRIP_PACK_LIMITS.paymentHours * HOUR_MS),
        })
        .onConflictDoNothing({ target: tripPacks.code })
        .returning();
    }
    if (!row) throw new Error('Could not generate a unique trip pack code');
    await this.audit.record({
      action: 'trip_pack.bought',
      actorUserId: auth.user.id,
      targetType: 'trip_pack',
      targetId: row.id,
      ip: meta.ip,
      metadata: { productId: product.id, price: product.price, currency: product.currency },
    });
    return this.getMine(auth.user.id, row.id);
  }

  async listMine(userId: string, page: HistoryPageQuery = {}): Promise<TripPack[]> {
    await this.sweep();
    const rows = await this.database.db
      .select()
      .from(tripPacks)
      .where(
        and(
          eq(tripPacks.userId, userId),
          page.before ? lt(tripPacks.createdAt, new Date(page.before)) : undefined,
        ),
      )
      .orderBy(desc(tripPacks.createdAt))
      .limit(page.limit ?? 50);
    return this.toPacks(rows);
  }

  async getMine(userId: string, packId: string): Promise<TripPack> {
    await this.sweep();
    const [row] = await this.database.db
      .select()
      .from(tripPacks)
      .where(and(eq(tripPacks.id, packId), eq(tripPacks.userId, userId)));
    if (!row) throw notFound('Trip pack not found');
    return (await this.toPacks([row]))[0]!;
  }

  /** A pack waiting for its payment, locked; null when it is not (or no longer) waiting. */
  async lockPending(tx: Transaction, packId: string): Promise<TripPackRow | null> {
    const [row] = await tx.select().from(tripPacks).where(eq(tripPacks.id, packId)).for('update');
    if (!row || row.status !== 'pending_payment') return null;
    if (row.paymentDueAt && row.paymentDueAt.getTime() < Date.now()) {
      // A reported payment keeps it waiting (staff may still find the money).
      const [reported] = await tx
        .select({ id: payments.id })
        .from(payments)
        .where(and(eq(payments.tripPackId, packId), eq(payments.status, 'reported')));
      if (!reported) return null;
    }
    return row;
  }

  /**
   * The money arrived: the pack becomes usable for `validityDays` from now. False when it can no
   * longer be activated (the payment is then refunded). Runs in the payment's transaction.
   */
  async activate(tx: Transaction, packId: string): Promise<TripPackRow | null> {
    if (!(await this.lockPending(tx, packId))) return null;
    const [row] = await tx
      .update(tripPacks)
      .set({
        status: 'active',
        activatedAt: new Date(),
        expiresAt: daysFromNow(await this.validityOf(tx, packId)),
        paymentDueAt: null,
        updatedAt: new Date(),
      })
      .where(and(eq(tripPacks.id, packId), eq(tripPacks.status, 'pending_payment')))
      .returning();
    return row ?? null;
  }

  /**
   * Spends `seats` trips of one of the user's active packs for a departure leaving at
   * `departsAt`, atomically (two bookings never spend the same trip). Null when the pack has not
   * enough trips left, is not active or expires before the departure.
   */
  async spend(
    tx: Transaction,
    userId: string,
    packId: string,
    seats: number,
    departsAt: Date,
  ): Promise<TripPackRow | null> {
    const [row] = await tx
      .update(tripPacks)
      .set({
        remaining: sql`${tripPacks.remaining} - ${seats}`,
        status: sql`case when ${tripPacks.remaining} - ${seats} = 0 then 'exhausted'::trip_pack_status else 'active'::trip_pack_status end`,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(tripPacks.id, packId),
          eq(tripPacks.userId, userId),
          eq(tripPacks.status, 'active'),
          gte(tripPacks.remaining, seats),
          gt(tripPacks.expiresAt, departsAt),
        ),
      )
      .returning();
    return row ?? null;
  }

  /**
   * Gives `seats` trips back (a booking cancelled in time, or a departure the operator
   * cancelled). Lost if the pack already expired. True when they went back.
   */
  async giveBack(tx: Transaction, packId: string, seats: number): Promise<boolean> {
    const [row] = await tx
      .update(tripPacks)
      .set({
        remaining: sql`least(${tripPacks.trips}, ${tripPacks.remaining} + ${seats})`,
        status: 'active',
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(tripPacks.id, packId),
          inArray(tripPacks.status, ['active', 'exhausted']),
          gt(tripPacks.expiresAt, new Date()),
        ),
      )
      .returning({ id: tripPacks.id });
    return Boolean(row);
  }

  /** Gives a pack whose payment was rejected a fresh time to pay. */
  async extendPayment(tx: Transaction, packId: string): Promise<void> {
    await tx
      .update(tripPacks)
      .set({ paymentDueAt: new Date(Date.now() + TRIP_PACK_LIMITS.paymentHours * HOUR_MS) })
      .where(and(eq(tripPacks.id, packId), eq(tripPacks.status, 'pending_payment')));
  }

  async row(db: Database | Transaction, packId: string): Promise<TripPackRow | undefined> {
    const [row] = await db.select().from(tripPacks).where(eq(tripPacks.id, packId));
    return row;
  }

  // --- Support: one extension per pack (ADR-330) ---------------------------------------------

  /** What support sees for a pack code before extending it. */
  async lookup(code: string): Promise<AdminTripPackLookup> {
    await this.sweep();
    const [row] = await this.database.db
      .select()
      .from(tripPacks)
      .where(eq(tripPacks.code, code.trim().toUpperCase()));
    if (!row) throw notFound('Trip pack not found');
    return this.lookupOf(row);
  }

  private async lookupOf(row: TripPackRow): Promise<AdminTripPackLookup> {
    const [holder] = await this.database.db
      .select({ firstName: users.firstName, lastName: users.lastName })
      .from(users)
      .where(eq(users.id, row.userId));
    const pack = (await this.toPacks([row]))[0]!;
    return {
      pack,
      holder: `${holder?.firstName ?? ''} ${holder?.lastName ?? ''}`.trim(),
      problem: tripPackExtensionProblem(pack, new Date()),
    };
  }

  /**
   * Extends the pack's validity once: `days` more from the later of its expiry and now, also when
   * it expired less than a week ago (it becomes active again). The passenger is told.
   */
  async extend(
    code: string,
    input: ExtendTripPackRequest,
    auth: Authenticated,
    meta: RequestMeta,
  ): Promise<AdminTripPackLookup> {
    const now = new Date();
    const extended = await this.database.db.transaction(async (tx) => {
      const [row] = await tx
        .select()
        .from(tripPacks)
        .where(eq(tripPacks.code, code.trim().toUpperCase()))
        .for('update');
      if (!row) throw notFound('Trip pack not found');
      const problem = tripPackExtensionProblem(
        {
          status: row.status,
          remaining: row.remaining,
          expiresAt: row.expiresAt?.toISOString() ?? null,
          extendedAt: row.extendedAt?.toISOString() ?? null,
        },
        now,
      );
      if (problem) {
        throw ApiException.conflict(
          problem === 'PACK_ALREADY_EXTENDED'
            ? 'This pack was already extended once'
            : 'This pack cannot be extended',
          problem,
        );
      }
      const from = Math.max(row.expiresAt!.getTime(), now.getTime());
      const [updated] = await tx
        .update(tripPacks)
        .set({
          status: 'active',
          expiresAt: new Date(from + input.days * DAY_MS),
          extendedAt: now,
          // The reminder before it expires goes out again for the new date.
          expiryNoticeSentAt: null,
          updatedAt: now,
        })
        .where(eq(tripPacks.id, row.id))
        .returning();
      await this.audit.record({
        action: 'trip_pack.extended',
        actorUserId: auth.user.id,
        targetType: 'trip_pack',
        targetId: row.id,
        ip: meta.ip,
        metadata: {
          code: row.code,
          days: input.days,
          reason: input.reason.trim(),
          from: row.expiresAt!.toISOString(),
          to: updated!.expiresAt!.toISOString(),
        },
      });
      return updated!;
    });
    this.notifications.send({
      kind: 'trip_pack_extended',
      userIds: [extended.userId],
      app: 'passenger',
      email: true,
      reference: { key: 'tripPackId', id: extended.id },
      text: (m, locale) =>
        m.tripPackExtended(
          extended.code,
          input.days,
          longDate(toNetworkIso(extended.expiresAt!), locale),
        ),
    });
    return this.lookupOf(extended);
  }

  /** `"San Félix ↔ Puerto Ordaz"`, for notices and staff queues. */
  async stretch(pack: Pick<TripPackRow, 'stopAId' | 'stopBId'>): Promise<string> {
    const stops = await this.stops.summaries([pack.stopAId, pack.stopBId]);
    return `${stops.get(pack.stopAId)?.city ?? '?'} ↔ ${stops.get(pack.stopBId)?.city ?? '?'}`;
  }

  /**
   * Lazy status changes, like expired holds: unpaid packs past their payment time are cancelled
   * and paid ones past their expiry expire (their unused trips are lost).
   */
  async sweep(): Promise<void> {
    const now = new Date();
    await this.database.db
      .update(tripPacks)
      .set({ status: 'expired', updatedAt: now })
      .where(and(eq(tripPacks.status, 'active'), lt(tripPacks.expiresAt, now)));
    const overdue = await this.database.db
      .select({ id: tripPacks.id })
      .from(tripPacks)
      .where(and(eq(tripPacks.status, 'pending_payment'), lt(tripPacks.paymentDueAt, now)));
    if (!overdue.length) return;
    const reported = new Set(
      (
        await this.database.db
          .select({ id: payments.tripPackId })
          .from(payments)
          .where(
            and(
              inArray(
                payments.tripPackId,
                overdue.map((o) => o.id),
              ),
              eq(payments.status, 'reported'),
            ),
          )
      ).map((r) => r.id),
    );
    const cancel = overdue.map((o) => o.id).filter((id) => !reported.has(id));
    if (!cancel.length) return;
    await this.database.db
      .update(tripPacks)
      .set({ status: 'cancelled', paymentDueAt: null, updatedAt: now })
      .where(and(inArray(tripPacks.id, cancel), eq(tripPacks.status, 'pending_payment')));
    await this.database.db
      .update(payments)
      .set({ status: 'cancelled' })
      .where(and(inArray(payments.tripPackId, cancel), eq(payments.status, 'pending')));
  }

  private async validityOf(tx: Transaction, packId: string): Promise<number> {
    const [row] = await tx
      .select({ days: tripPacks.validityDays })
      .from(tripPacks)
      .where(eq(tripPacks.id, packId));
    return row?.days ?? DEFAULT_TRIP_PACK_VALIDITY_DAYS;
  }

  private async toPacks(rows: TripPackRow[]): Promise<TripPack[]> {
    if (!rows.length) return [];
    const ids = rows.map((r) => r.id);
    const [stops, areas, paymentRows] = await Promise.all([
      this.stops.summaries([...new Set(rows.flatMap((r) => [r.stopAId, r.stopBId]))]),
      this.database.db
        .select({ id: operatingZones.id, name: operatingZones.name })
        .from(operatingZones)
        .where(inArray(operatingZones.id, [...new Set(rows.map((r) => r.zoneId))])),
      this.database.db.select().from(payments).where(inArray(payments.tripPackId, ids)),
    ]);
    return rows.map((row) => {
      const payment = currentPayment(
        paymentRows.filter((p) => p.tripPackId === row.id),
        row.status === 'pending_payment',
      );
      return {
        id: row.id,
        code: row.code,
        productId: row.productId,
        zone: areas.find((a) => a.id === row.zoneId) ?? {
          id: row.zoneId,
          name: '',
        },
        stops: [stops.get(row.stopAId)!, stops.get(row.stopBId)!] as [StopSummary, StopSummary],
        mode: row.mode,
        trips: row.trips,
        remaining: row.remaining,
        price: row.price,
        currency: row.currency,
        unitPrice: row.unitPrice,
        validityDays: row.validityDays,
        status: row.status,
        paymentDueAt:
          row.status === 'pending_payment' && row.paymentDueAt
            ? row.paymentDueAt.toISOString()
            : null,
        expiresAt: row.expiresAt?.toISOString() ?? null,
        activatedAt: row.activatedAt?.toISOString() ?? null,
        extendedAt: row.extendedAt?.toISOString() ?? null,
        payment: payment ? toPayment(payment) : null,
        createdAt: row.createdAt.toISOString(),
      };
    });
  }

  private async products(onlyActive: boolean): Promise<TripPackProduct[]> {
    const rows = await this.database.db
      .select({
        product: tripPackProducts,
        area: { id: operatingZones.id, name: operatingZones.name },
      })
      .from(tripPackProducts)
      .innerJoin(operatingZones, eq(operatingZones.id, tripPackProducts.zoneId))
      .where(onlyActive ? eq(tripPackProducts.active, true) : undefined)
      .orderBy(asc(operatingZones.name), asc(tripPackProducts.mode), asc(tripPackProducts.trips));
    const stops = await this.stops.summaries([
      ...new Set(rows.flatMap((r) => [r.product.stopAId, r.product.stopBId])),
    ]);
    return rows.map(({ product, area }) => toProduct(product, area, stops));
  }

  private async product(productId: string): Promise<TripPackProduct> {
    const product = (await this.products(false)).find((p) => p.id === productId);
    if (!product) throw notFound('Product not found');
    return product;
  }

  /** Validated values: both stops in the zone, sensible trips, price and validity. */
  private async productValues(input: TripPackProductInput) {
    const [a, b] = input.stopIds;
    if (a === b) throw invalid('The two stops of the stretch must be different');
    const inArea = new Set(
      (
        await this.database.db
          .select({ id: stopsTable.id })
          .from(stopsTable)
          .where(eq(stopsTable.zoneId, input.zoneId))
      ).map((s) => s.id),
    );
    if (!inArea.has(a) || !inArea.has(b)) {
      throw ApiException.conflict('Both stops must belong to the zone', 'STOPS_OUTSIDE_ZONE');
    }
    if (!(Number(input.price) > 0)) throw invalid('The price must be greater than zero');
    if (input.maxFare !== undefined && input.maxFare !== null && !(Number(input.maxFare) > 0)) {
      throw invalid('The cap per trip must be greater than zero');
    }
    return {
      zoneId: input.zoneId,
      stopAId: a,
      stopBId: b,
      mode: input.mode,
      trips: input.trips,
      price: Number(input.price).toFixed(2),
      currency: input.currency,
      validityDays: input.validityDays ?? DEFAULT_TRIP_PACK_VALIDITY_DAYS,
      maxFare: input.maxFare ? Number(input.maxFare).toFixed(2) : null,
      active: input.active ?? true,
    };
  }

  private recordProduct(
    action: string,
    row: TripPackProductRow,
    auth: Authenticated,
    meta: RequestMeta,
    metadata: Record<string, unknown> = {},
  ) {
    return this.audit.record({
      action,
      actorUserId: auth.user.id,
      targetType: 'trip_pack_product',
      targetId: row.id,
      ip: meta.ip,
      metadata,
    });
  }
}

function toProduct(
  row: TripPackProductRow,
  area: { id: string; name: string },
  stops: Map<string, StopSummary>,
): TripPackProduct {
  return {
    id: row.id,
    zone: area,
    stops: [stops.get(row.stopAId)!, stops.get(row.stopBId)!],
    mode: row.mode,
    trips: row.trips,
    price: row.price,
    currency: row.currency,
    unitPrice: unitPriceOf(row.price, row.trips),
    validityDays: row.validityDays,
    maxFare: row.maxFare,
    active: row.active,
  };
}

const daysFromNow = (days: number) => new Date(Date.now() + days * DAY_MS);

function randomCode(length: number): string {
  let code = '';
  for (let i = 0; i < length; i++) code += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
  return code;
}
