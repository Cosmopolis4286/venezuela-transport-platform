import { Injectable } from '@nestjs/common';
import {
  ADMIN_QUEUE_KEYS,
  NETWORK_UTC_OFFSET,
  platformRoleHasPermission,
  todayInVenezuela,
  type AdminDayFigures,
  type AdminDaySummary,
  type AdminOverview,
  type AdminQueue,
  type AdminQueueKey,
  type Currency,
  type PlatformPermission,
  type PlatformRole,
} from '@vtp/shared-types';
import {
  and,
  eq,
  gt,
  gte,
  isNotNull,
  isNull,
  lt,
  or,
  sql,
  type AnyColumn,
  type SQL,
} from 'drizzle-orm';
import type { PgTable } from 'drizzle-orm/pg-core';
import { TtlCache } from '../../common/ttl-cache.js';
import { DatabaseService } from '../../database/database.service.js';
import { problemReports, trips } from '../bookings/bookings.schema.js';
import { users } from '../identity/identity.schema.js';
import { addDays } from '../network/departures.js';
import { applications, documentRenewals, driverPhotos } from '../onboarding/onboarding.schema.js';
import { stopProposals } from '../network/network.schema.js';
import { organizations } from '../organizations/organizations.schema.js';
import { payments } from '../payments/payments.schema.js';
import { roadReports } from '../road-reports/road-reports.schema.js';
import { settlementEntries } from '../settlements/settlements.schema.js';
import { supportTickets } from '../support/support-tickets.schema.js';
import { safetyIncidents, taxiRides } from '../taxi/taxi.schema.js';

/** What a role needs to see a queue, and the table and columns that count it. */
interface QueueSource {
  permission: PlatformPermission;
  table: PgTable;
  /** The column that says since when the item waits. */
  since: AnyColumn;
  where: () => SQL | undefined;
}

const QUEUES: Record<AdminQueueKey, QueueSource> = {
  safety: {
    permission: 'safety.manage',
    table: safetyIncidents,
    since: safetyIncidents.createdAt,
    where: () => isNull(safetyIncidents.resolvedAt),
  },
  // Money the platform received and must send back: refunds due and excess left over (ADR-191).
  refunds: {
    permission: 'finance.manage',
    table: payments,
    since: payments.updatedAt,
    where: () =>
      and(
        isNull(payments.collectorOrganizationId),
        or(
          eq(payments.status, 'refund_due'),
          and(
            eq(payments.status, 'confirmed'),
            isNotNull(payments.excessAmount),
            isNull(payments.excessRefundedAt),
          ),
        ),
      ),
  },
  applications: {
    permission: 'applications.view',
    table: applications,
    since: applications.submittedAt,
    where: () => eq(applications.status, 'submitted'),
  },
  organizations: {
    permission: 'organizations.view',
    table: organizations,
    since: organizations.createdAt,
    where: () => eq(organizations.status, 'pending_review'),
  },
  renewals: {
    permission: 'applications.review',
    table: documentRenewals,
    since: documentRenewals.uploadedAt,
    where: () => eq(documentRenewals.status, 'pending'),
  },
  photos: {
    permission: 'applications.review',
    table: driverPhotos,
    since: driverPhotos.uploadedAt,
    where: () => eq(driverPhotos.status, 'pending'),
  },
  problem_reports: {
    permission: 'bookings.search',
    table: problemReports,
    since: problemReports.createdAt,
    where: () => eq(problemReports.status, 'open'),
  },
  support: {
    permission: 'support.manage',
    table: supportTickets,
    since: supportTickets.updatedAt,
    where: () => eq(supportTickets.status, 'open'),
  },
  road_reports: {
    permission: 'roads.moderate',
    table: roadReports,
    since: roadReports.createdAt,
    where: () => and(eq(roadReports.status, 'pending'), gt(roadReports.expiresAt, new Date())),
  },
  // Localities drivers proposed, waiting for VTP to approve, join or reject them (ADR-320).
  stop_proposals: {
    permission: 'network.manage',
    table: stopProposals,
    since: stopProposals.createdAt,
    where: () => eq(stopProposals.status, 'pending'),
  },
};

/**
 * The staff home in one read (ADR-283). Everything here is the same for every person of a role, so
 * it is cached per role for a few seconds: the home page, the bell and the sidebar badges of all
 * the staff online cost one set of small count queries per role, not one list each per page view.
 */
@Injectable()
export class AdminOverviewService {
  private readonly cache = new TtlCache<AdminOverview>(10_000, 20);

  constructor(private readonly database: DatabaseService) {}

  overview(role: PlatformRole): Promise<AdminOverview> {
    return this.cache.get(role, () => this.build(role));
  }

  private async build(role: PlatformRole): Promise<AdminOverview> {
    const [queues, day] = await Promise.all([
      this.queues(role),
      platformRoleHasPermission(role, 'metrics.view') ? this.day() : Promise.resolve(null),
    ]);
    return { generatedAt: new Date().toISOString(), queues, day };
  }

  /** The queues this role may see, each with its size and the age of its oldest item. */
  private async queues(role: PlatformRole): Promise<AdminQueue[]> {
    const db = this.database.db;
    const visible = ADMIN_QUEUE_KEYS.filter((key) =>
      platformRoleHasPermission(role, QUEUES[key].permission),
    );
    return Promise.all(
      visible.map(async (key): Promise<AdminQueue> => {
        const source = QUEUES[key];
        const [row] = await db
          .select({
            count: sql<number>`count(*)::int`,
            oldest: sql<Date | null>`min(${source.since})`,
          })
          .from(source.table)
          .where(source.where());
        return {
          key,
          count: row?.count ?? 0,
          oldestAt: row?.oldest ? new Date(row.oldest).toISOString() : null,
        };
      }),
    );
  }

  private async day(): Promise<AdminDaySummary> {
    const today = todayInVenezuela();
    const start = new Date(`${today}T00:00:00${NETWORK_UTC_OFFSET}`);
    const now = new Date();
    const yesterdayStart = new Date(`${addDays(today, -1)}T00:00:00${NETWORK_UTC_OFFSET}`);
    // Yesterday only up to this time of day: comparing a whole day with half of today misleads.
    const yesterdayEnd = new Date(yesterdayStart.getTime() + (now.getTime() - start.getTime()));
    const [current, previous, tripRows] = await Promise.all([
      this.figures(start, new Date(now.getTime() + 1)),
      this.figures(yesterdayStart, yesterdayEnd),
      this.database.db
        .select({
          scheduled: sql<number>`(count(*) filter (where ${trips.status} = 'scheduled' and ${trips.departedAt} is null))::int`,
          inRoute: sql<number>`(count(*) filter (where ${trips.status} = 'scheduled' and ${trips.departedAt} is not null and ${trips.arrivedAt} is null))::int`,
          arrived: sql<number>`(count(*) filter (where ${trips.status} = 'scheduled' and ${trips.arrivedAt} is not null))::int`,
          cancelled: sql<number>`(count(*) filter (where ${trips.status} = 'cancelled'))::int`,
        })
        .from(trips)
        .where(eq(trips.serviceDate, today)),
    ]);
    return {
      date: today,
      today: current,
      yesterday: previous,
      trips: tripRows[0] ?? { scheduled: 0, inRoute: 0, arrived: 0, cancelled: 0 },
    };
  }

  /** Paid bookings and their fares, new people and taxi rides asked for, in [from, to). */
  private async figures(from: Date, to: Date): Promise<AdminDayFigures> {
    const db = this.database.db;
    const [sales, signups, rides] = await Promise.all([
      db
        .select({
          currency: settlementEntries.currency,
          bookings: sql<number>`count(*)::int`,
          amount: sql<string>`coalesce(sum(${settlementEntries.gross}), 0)::numeric(14, 2)::text`,
        })
        .from(settlementEntries)
        .where(
          and(
            eq(settlementEntries.kind, 'booking'),
            gte(settlementEntries.createdAt, from),
            lt(settlementEntries.createdAt, to),
          ),
        )
        .groupBy(settlementEntries.currency),
      db
        .select({ n: sql<number>`count(*)::int` })
        .from(users)
        .where(and(eq(users.guest, false), gte(users.createdAt, from), lt(users.createdAt, to))),
      db
        .select({ n: sql<number>`count(*)::int` })
        .from(taxiRides)
        .where(and(gte(taxiRides.createdAt, from), lt(taxiRides.createdAt, to))),
    ]);
    return {
      bookings: sales.reduce((sum, row) => sum + row.bookings, 0),
      sales: sales.map((row) => ({ currency: row.currency as Currency, amount: row.amount })),
      newUsers: signups[0]?.n ?? 0,
      taxiRides: rides[0]?.n ?? 0,
    };
  }
}
