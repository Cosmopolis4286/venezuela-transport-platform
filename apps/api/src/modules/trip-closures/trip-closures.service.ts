import { HttpStatus, Injectable } from '@nestjs/common';
import {
  addAmounts,
  CURRENCIES,
  type CashAmount,
  type CloseTripRequest,
  type TripClosure,
  type TripClosureDiscrepancy,
} from '@vtp/shared-types';
import { and, desc, eq, gte, isNotNull, isNull, lte, sql } from 'drizzle-orm';
import { ApiException } from '../../common/errors/api.exception.js';
import { DatabaseService } from '../../database/database.service.js';
import { AuditService } from '../audit/audit.service.js';
import { cashSales } from '../cash-sales/cash-sales.schema.js';
import { bookingPassengers, bookings, trips } from '../bookings/bookings.schema.js';
import { users } from '../identity/identity.schema.js';
import type { Authenticated, RequestMeta } from '../identity/sessions.service.js';
import { routes } from '../network/network.schema.js';
import type { OrganizationAccess } from '../organizations/organization-access.js';
import { compareAmounts, subtractAmounts } from '../payments/money.js';
import { tripClosures, type TripClosureRow } from './trip-closures.schema.js';

const notFound = (message: string) => new ApiException('NOT_FOUND', message, HttpStatus.NOT_FOUND);

/** Sums amounts per currency, dropping the empty ones, in a fixed currency order. */
function totals(items: CashAmount[]): CashAmount[] {
  return CURRENCIES.flatMap((currency) => {
    const amount = addAmounts(...items.filter((i) => i.currency === currency).map((i) => i.amount));
    return compareAmounts(amount, '0.00') === 0 ? [] : [{ currency, amount }];
  });
}

/** Cash differences (declared against expected) and cash bookings left unboarded. */
export function discrepanciesOf(
  expected: CashAmount[],
  declared: CashAmount[],
  unboardedCashBookings: number,
): TripClosureDiscrepancy[] {
  const found: TripClosureDiscrepancy[] = [];
  for (const currency of CURRENCIES) {
    const want = expected.find((e) => e.currency === currency)?.amount ?? '0.00';
    const got = declared.find((d) => d.currency === currency)?.amount ?? '0.00';
    const order = compareAmounts(got, want);
    if (order < 0) {
      found.push({
        kind: 'cash_short',
        currency,
        amount: subtractAmounts(want, got),
        count: null,
      });
    } else if (order > 0) {
      found.push({
        kind: 'cash_over',
        currency,
        amount: subtractAmounts(got, want),
        count: null,
      });
    }
  }
  if (unboardedCashBookings > 0) {
    found.push({
      kind: 'unboarded_cash_bookings',
      currency: null,
      amount: null,
      count: unboardedCashBookings,
    });
  }
  return found;
}

/**
 * Cash closing of a trip (ADR-186): the driver declares the cash they hold; the API compares it
 * with the cash reservations collected when passengers boarded and the cash sales the driver
 * recorded for that route and day, and with the manifest and the boardings.
 */
@Injectable()
export class TripClosuresService {
  constructor(
    private readonly database: DatabaseService,
    private readonly audit: AuditService,
  ) {}

  async close(
    access: OrganizationAccess,
    tripId: string,
    input: CloseTripRequest,
    auth: Authenticated,
    meta: RequestMeta,
  ): Promise<TripClosure> {
    const organizationId = access.organization.id;
    const declared = totals(input.declaredCash);
    const closureId = await this.database.db.transaction(async (tx) => {
      const [trip] = await tx
        .select()
        .from(trips)
        .where(and(eq(trips.id, tripId), eq(trips.organizationId, organizationId)))
        .for('update');
      // Only the driver of the trip closes it (a frequency day nobody is assigned to: any driver).
      if (!trip || (trip.driverUserId && trip.driverUserId !== auth.user.id)) {
        throw notFound('Trip not found');
      }
      if (!trip.departedAt) {
        throw ApiException.conflict('The trip has not left yet', 'TRIP_NOT_DEPARTED');
      }
      // Freeze the manifest and cash only after the vehicle has reached its destination.
      if (!trip.arrivedAt) {
        throw ApiException.conflict('The trip has not arrived yet');
      }
      const [existing] = await tx
        .select({ id: tripClosures.id })
        .from(tripClosures)
        .where(eq(tripClosures.tripId, tripId));
      if (existing)
        throw ApiException.conflict('This trip is already closed', 'TRIP_ALREADY_CLOSED');

      const [people] = await tx
        .select({
          passengers: sql<number>`count(*)::int`,
          boarded: sql<number>`count(${bookingPassengers.boardedAt})::int`,
        })
        .from(bookingPassengers)
        .innerJoin(bookings, eq(bookings.id, bookingPassengers.bookingId))
        .where(
          and(
            eq(bookingPassengers.tripId, tripId),
            eq(bookingPassengers.active, true),
            eq(bookingPassengers.kind, 'person'),
            eq(bookings.status, 'confirmed'),
          ),
        );
      const collected = await tx
        .select({ currency: bookings.currency, amount: bookings.totalAmount })
        .from(bookings)
        .where(
          and(
            eq(bookings.tripId, tripId),
            eq(bookings.payOnBoarding, true),
            isNotNull(bookings.cashCollectedAt),
            eq(bookings.status, 'confirmed'),
          ),
        );
      const [unboarded] = await tx
        .select({ n: sql<number>`count(*)::int` })
        .from(bookings)
        .where(
          and(
            eq(bookings.tripId, tripId),
            eq(bookings.payOnBoarding, true),
            isNull(bookings.cashCollectedAt),
            eq(bookings.status, 'confirmed'),
          ),
        );
      const recorded = await tx
        .select({ currency: cashSales.currency, amount: cashSales.amount })
        .from(cashSales)
        .where(
          and(
            eq(cashSales.organizationId, organizationId),
            isNull(cashSales.voidedAt),
            // Only sales explicitly resolved to this trip are included. Unassigned offline
            // sales are intentionally excluded here: guessing by driver/route/day can count the
            // same sale in multiple closures when a driver runs the route more than once.
            eq(cashSales.tripId, tripId),
          ),
        );
      const expected = totals([...collected, ...recorded]);
      const discrepancies = discrepanciesOf(expected, declared, unboarded?.n ?? 0);
      const [row] = await tx
        .insert(tripClosures)
        .values({
          organizationId,
          tripId,
          closedByUserId: auth.user.id,
          manifestPassengers: people?.passengers ?? 0,
          boardedPassengers: people?.boarded ?? 0,
          expectedCash: expected,
          declaredCash: declared,
          discrepancies,
          status: discrepancies.length ? 'review' : 'balanced',
          notes: input.notes?.trim() || null,
        })
        .returning({ id: tripClosures.id });
      return row!.id;
    });
    await this.audit.record({
      action: 'trip.closed',
      actorUserId: auth.user.id,
      targetType: 'trip',
      targetId: tripId,
      ip: meta.ip,
      metadata: { organizationId, closureId },
    });
    return (await this.byIds(organizationId, [closureId]))[0]!;
  }

  /** Closings of the organization on a service date (default: all recent), newest first. */
  async list(access: OrganizationAccess, date?: string): Promise<TripClosure[]> {
    const rows = await this.database.db
      .select({ id: tripClosures.id })
      .from(tripClosures)
      .innerJoin(trips, eq(trips.id, tripClosures.tripId))
      .where(
        and(
          eq(tripClosures.organizationId, access.organization.id),
          date ? gte(trips.serviceDate, date) : undefined,
          date ? lte(trips.serviceDate, date) : undefined,
        ),
      )
      .orderBy(desc(tripClosures.closedAt))
      .limit(200);
    return this.byIds(
      access.organization.id,
      rows.map((r) => r.id),
    );
  }

  async review(
    access: OrganizationAccess,
    closureId: string,
    notes: string,
    auth: Authenticated,
    meta: RequestMeta,
  ): Promise<TripClosure> {
    const organizationId = access.organization.id;
    const [updated] = await this.database.db
      .update(tripClosures)
      .set({
        status: 'reviewed',
        reviewedByUserId: auth.user.id,
        reviewedAt: new Date(),
        reviewNotes: notes.trim(),
      })
      .where(
        and(
          eq(tripClosures.id, closureId),
          eq(tripClosures.organizationId, organizationId),
          eq(tripClosures.status, 'review'),
        ),
      )
      .returning({ id: tripClosures.id });
    if (!updated) {
      // Not found, or nothing to review (balanced or already reviewed).
      const [existing] = await this.database.db
        .select({ id: tripClosures.id })
        .from(tripClosures)
        .where(
          and(eq(tripClosures.id, closureId), eq(tripClosures.organizationId, organizationId)),
        );
      if (!existing) throw notFound('Closing not found');
      throw ApiException.conflict('This closing has nothing to review');
    }
    await this.audit.record({
      action: 'trip.closure_reviewed',
      actorUserId: auth.user.id,
      targetType: 'trip_closure',
      targetId: closureId,
      ip: meta.ip,
      metadata: { organizationId },
    });
    return (await this.byIds(organizationId, [closureId]))[0]!;
  }

  private async byIds(organizationId: string, ids: string[]): Promise<TripClosure[]> {
    if (!ids.length) return [];
    const rows = await this.database.db
      .select({
        closure: tripClosures,
        serviceDate: trips.serviceDate,
        route: { id: routes.id, name: routes.name },
        closedBy: { firstName: users.firstName, lastName: users.lastName },
      })
      .from(tripClosures)
      .innerJoin(trips, eq(trips.id, tripClosures.tripId))
      .innerJoin(routes, eq(routes.id, trips.routeId))
      .leftJoin(users, eq(users.id, tripClosures.closedByUserId))
      .where(
        and(
          eq(tripClosures.organizationId, organizationId),
          sql`${tripClosures.id} in (${sql.join(
            ids.map((id) => sql`${id}::uuid`),
            sql`, `,
          )})`,
        ),
      )
      .orderBy(desc(tripClosures.closedAt));
    return rows.map((r) => view(r.closure, r.serviceDate, r.route, r.closedBy));
  }
}

function view(
  c: TripClosureRow,
  serviceDate: string,
  route: { id: string; name: string },
  closedBy: { firstName: string | null; lastName: string | null } | null,
): TripClosure {
  return {
    id: c.id,
    tripId: c.tripId,
    serviceDate,
    route,
    closedAt: c.closedAt.toISOString(),
    closedBy: closedBy
      ? [closedBy.firstName, closedBy.lastName].filter(Boolean).join(' ') || null
      : null,
    manifest: {
      passengers: c.manifestPassengers,
      boarded: c.boardedPassengers,
      noShow: c.manifestPassengers - c.boardedPassengers,
    },
    expectedCash: c.expectedCash,
    declaredCash: c.declaredCash,
    discrepancies: c.discrepancies,
    status: c.status,
    notes: c.notes,
    reviewedAt: c.reviewedAt?.toISOString() ?? null,
    reviewNotes: c.reviewNotes,
  };
}
