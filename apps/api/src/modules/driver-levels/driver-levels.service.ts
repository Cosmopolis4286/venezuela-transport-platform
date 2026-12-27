import {
  HttpStatus,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from '@nestjs/common';
import {
  DEFAULT_ADVANCE_WEEKLY_PERCENT,
  DEFAULT_PAYMENT_GRACE_DAYS,
  DRIVER_LEVEL_HISTORY_LIMIT,
  todayInVenezuela,
  DRIVER_RATING_WINDOW,
  MAX_ADVANCE_LIMIT,
  MAX_ADVANCE_WEEKLY_PERCENT,
  MAX_PAYMENT_GRACE_DAYS,
  type AdminDriverLevelRow,
  type DriverLevelConfig,
  type DriverLevelSettings,
  type DriverLevelsConfig,
  type DriverMetrics,
  type MyDriverLevel,
  type ReplaceDriverLevelsRequest,
} from '@vtp/shared-types';
import { and, desc, eq, inArray, isNotNull, isNull, lte, notInArray, sql } from 'drizzle-orm';
import { ApiException } from '../../common/errors/api.exception.js';
import { AppConfigService } from '../../config/app-config.service.js';
import { DatabaseService } from '../../database/database.service.js';
import { AuditService } from '../audit/audit.service.js';
import { cannotDriveSql } from '../onboarding/document-exceptions.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { trips } from '../bookings/bookings.schema.js';
import { users } from '../identity/identity.schema.js';
import type { Authenticated, RequestMeta } from '../identity/sessions.service.js';
import { memberships, organizations } from '../organizations/organizations.schema.js';
import { DebtPaymentsService } from '../settlements/debt-payments.service.js';
import { driverDebtReports } from '../settlements/settlements.schema.js';
import { driverQualityActions, taxiRides } from '../taxi/taxi.schema.js';
import {
  driverLevelChanges,
  driverLevelSettings,
  driverLevels,
  driverLevelStatus,
  type DriverLevelRow,
} from './driver-levels.schema.js';
import {
  heldReason,
  isLate,
  ladderProblem,
  levelIndexFor,
  progressFor,
  projectNext,
} from './levels.js';

const SWEEP_EVERY_MS = 60 * 60_000;
const MONTH_MS = 30.4375 * 86_400_000;

const DEFAULT_SETTINGS: DriverLevelSettings = {
  punctualPayments: true,
  paymentGraceDays: DEFAULT_PAYMENT_GRACE_DAYS,
  documentsUpToDate: true,
  advanceWeeklyPercent: DEFAULT_ADVANCE_WEEKLY_PERCENT,
  financingEnabled: false,
};

/** `financing` is left out while financing is off: nothing about it leaves the API then. */
const toConfig = (row: DriverLevelRow, financingEnabled = false): DriverLevelConfig => ({
  id: row.id,
  name: row.name,
  minTrips: row.minTrips,
  minMonths: row.minMonths,
  minRating: row.minRating === null ? null : Number(row.minRating),
  minRatedTrips: row.minRatedTrips,
  benefits: row.benefits,
  commissionDiscount: row.commissionDiscount,
  ...(financingEnabled ? { financing: row.financing, advanceLimit: row.advanceLimit } : {}),
});

/**
 * Levels of the independent drivers (ADR-075): the ladder the administrator defines, and where
 * each driver stands on it from their finished trips, months on the platform and ratings. The
 * placement is recomputed every hour and whenever the ladder changes, and each change is logged.
 */
@Injectable()
export class DriverLevelsService implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(DriverLevelsService.name);
  private timer: NodeJS.Timeout | undefined;

  constructor(
    private readonly database: DatabaseService,
    private readonly config: AppConfigService,
    private readonly audit: AuditService,
    private readonly debts: DebtPaymentsService,
    private readonly notifications: NotificationsService,
  ) {}

  onApplicationBootstrap(): void {
    // Tests call sweep() themselves.
    if (this.config.get('NODE_ENV') === 'test') return;
    this.timer = setInterval(() => {
      this.sweep().catch((error: unknown) =>
        this.logger.error(`Driver levels sweep failed: ${(error as Error).message}`),
      );
    }, SWEEP_EVERY_MS);
    this.timer.unref();
  }

  onApplicationShutdown(): void {
    clearInterval(this.timer);
  }

  // --- The ladder ---------------------------------------------------------------------------

  private async ladder(): Promise<DriverLevelRow[]> {
    return this.database.db.select().from(driverLevels).orderBy(driverLevels.position);
  }

  async settings(): Promise<DriverLevelSettings> {
    const [row] = await this.database.db.select().from(driverLevelSettings);
    return row
      ? {
          punctualPayments: row.punctualPayments,
          paymentGraceDays: row.paymentGraceDays,
          documentsUpToDate: row.documentsUpToDate,
          advanceWeeklyPercent: row.advanceWeeklyPercent,
          financingEnabled: row.financingEnabled,
        }
      : DEFAULT_SETTINGS;
  }

  async current(): Promise<DriverLevelsConfig> {
    const settings = await this.settings();
    return {
      settings,
      levels: (await this.ladder()).map((row) => toConfig(row, settings.financingEnabled)),
    };
  }

  async replace(
    auth: Authenticated,
    input: ReplaceDriverLevelsRequest,
    meta: RequestMeta,
  ): Promise<DriverLevelsConfig> {
    const { settings } = input;
    const problem =
      ladderProblem(input.levels) ??
      (settings.paymentGraceDays < 0 || settings.paymentGraceDays > MAX_PAYMENT_GRACE_DAYS
        ? 'The grace days are out of range'
        : null) ??
      (settings.advanceWeeklyPercent < 1 ||
      settings.advanceWeeklyPercent > MAX_ADVANCE_WEEKLY_PERCENT
        ? 'The advance share is out of range'
        : null) ??
      (input.levels.some((l) => Number(l.advanceLimit ?? 0) > MAX_ADVANCE_LIMIT)
        ? 'The advance limit is out of range'
        : null);
    if (problem) {
      throw new ApiException(
        'VALIDATION_FAILED',
        problem,
        HttpStatus.BAD_REQUEST,
        'DRIVER_LEVELS_INVALID',
      );
    }
    await this.database.db.transaction(async (tx) => {
      await tx
        .insert(driverLevelSettings)
        .values({ id: 1, ...settings })
        .onConflictDoUpdate({
          target: driverLevelSettings.id,
          set: { ...settings, updatedAt: new Date() },
        });
      const existing = new Set(
        (await tx.select({ id: driverLevels.id }).from(driverLevels)).map((r) => r.id),
      );
      const keep: string[] = [];
      for (const [position, level] of input.levels.entries()) {
        const values = {
          position,
          name: level.name.trim(),
          minTrips: level.minTrips,
          minMonths: level.minMonths,
          minRating: level.minRating === null ? null : level.minRating.toFixed(2),
          minRatedTrips: level.minRatedTrips,
          benefits: level.benefits?.trim() || null,
          commissionDiscount: Number(level.commissionDiscount).toFixed(2),
        };
        // Financing marks are only editable while financing is on; off, they stay as they are.
        const financing = settings.financingEnabled
          ? {
              financing: level.financing === true,
              advanceLimit:
                level.financing === true ? Number(level.advanceLimit ?? 0).toFixed(2) : '0.00',
            }
          : {};
        if (level.id && existing.has(level.id)) {
          await tx
            .update(driverLevels)
            .set({ ...values, ...financing, updatedAt: new Date() })
            .where(eq(driverLevels.id, level.id));
          keep.push(level.id);
        } else {
          const [row] = await tx
            .insert(driverLevels)
            .values({ ...values, ...financing })
            .returning({ id: driverLevels.id });
          keep.push(row!.id);
        }
      }
      await tx.delete(driverLevels).where(notInArray(driverLevels.id, keep));
    });
    await this.audit.record({
      action: 'driver_levels.replaced',
      actorUserId: auth.user.id,
      targetType: 'driver_levels',
      ip: meta.ip,
      metadata: { levels: input.levels.map((l) => l.name.trim()), settings },
    });
    await this.sweep();
    return this.current();
  }

  // --- Numbers --------------------------------------------------------------------------------

  /** Independent drivers: those who drive for a platform-run line. */
  private async independentDrivers(): Promise<string[]> {
    const rows = await this.database.db
      .selectDistinct({ userId: memberships.userId })
      .from(memberships)
      .innerJoin(organizations, eq(organizations.id, memberships.organizationId))
      .where(and(eq(organizations.operatedByPlatform, true), eq(memberships.role, 'driver')));
    return rows.map((r) => r.userId);
  }

  private async metrics(
    userIds: string[],
    late: Map<string, boolean>,
    checkDocuments: boolean,
    now = new Date(),
  ): Promise<Map<string, DriverMetrics>> {
    const db = this.database.db;
    const result = new Map<string, DriverMetrics>();
    if (!userIds.length) return result;
    const platformRide = and(
      inArray(taxiRides.driverUserId, userIds),
      eq(organizations.operatedByPlatform, true),
    );
    const [rides, departures, joined, ranked, suspensions, expired] = await Promise.all([
      db
        .select({ userId: taxiRides.driverUserId, n: sql<number>`count(*)::int` })
        .from(taxiRides)
        .innerJoin(organizations, eq(organizations.id, taxiRides.organizationId))
        .where(and(platformRide, eq(taxiRides.status, 'completed')))
        .groupBy(taxiRides.driverUserId),
      db
        .select({ userId: trips.driverUserId, n: sql<number>`count(*)::int` })
        .from(trips)
        .innerJoin(organizations, eq(organizations.id, trips.organizationId))
        .where(
          and(
            inArray(trips.driverUserId, userIds),
            eq(organizations.operatedByPlatform, true),
            isNotNull(trips.arrivedAt),
          ),
        )
        .groupBy(trips.driverUserId),
      db
        .select({ userId: memberships.userId, since: sql<Date>`min(${memberships.createdAt})` })
        .from(memberships)
        .innerJoin(organizations, eq(organizations.id, memberships.organizationId))
        .where(
          and(
            inArray(memberships.userId, userIds),
            eq(memberships.role, 'driver'),
            eq(organizations.operatedByPlatform, true),
          ),
        )
        .groupBy(memberships.userId),
      this.latestRatings(userIds),
      db
        .select({ userId: driverQualityActions.userId })
        .from(driverQualityActions)
        .where(
          and(
            inArray(driverQualityActions.userId, userIds),
            eq(driverQualityActions.kind, 'suspension'),
            isNull(driverQualityActions.liftedAt),
          ),
        ),
      checkDocuments
        ? db
            .execute<{ user_id: string }>(cannotDriveSql(todayInVenezuela(now)))
            .then((r) => r.rows.map((row) => row.user_id))
        : Promise.resolve([] as string[]),
    ]);
    const count = (rows: { userId: string | null; n: number }[]) =>
      new Map(rows.map((r) => [r.userId, r.n]));
    const rideCount = count(rides);
    const tripCount = count(departures);
    const since = new Map(joined.map((r) => [r.userId, new Date(r.since)]));
    const suspended = new Set(suspensions.map((s) => s.userId));
    const overdue = new Set(expired);
    for (const userId of userIds) {
      const start = since.get(userId);
      result.set(userId, {
        trips: (rideCount.get(userId) ?? 0) + (tripCount.get(userId) ?? 0),
        months: start ? Math.max(0, Math.floor((now.getTime() - start.getTime()) / MONTH_MS)) : 0,
        rating: ranked.get(userId) ?? { average: null, count: 0 },
        suspended: suspended.has(userId),
        lateOnPayments: late.get(userId) ?? false,
        documentsOverdue: overdue.has(userId),
        joinedAt: start ? start.toISOString() : null,
      });
    }
    return result;
  }

  /** The average of each driver's latest ratings on platform lines, with how many it rests on. */
  private async latestRatings(
    userIds: string[],
  ): Promise<Map<string, { average: number | null; count: number }>> {
    const db = this.database.db;
    const position = sql<number>`row_number() over (partition by ${taxiRides.driverUserId} order by ${taxiRides.ratedAt} desc)`;
    const ranked = db
      .select({
        userId: sql<string>`${taxiRides.driverUserId}`.as('user_id'),
        stars: sql<number>`${taxiRides.rating}`.as('stars'),
        position: position.as('position'),
      })
      .from(taxiRides)
      .innerJoin(organizations, eq(organizations.id, taxiRides.organizationId))
      .where(
        and(
          inArray(taxiRides.driverUserId, userIds),
          isNotNull(taxiRides.rating),
          eq(organizations.operatedByPlatform, true),
        ),
      )
      .as('ranked');
    const rows = await db
      .select({
        userId: ranked.userId,
        sum: sql<string>`sum(${ranked.stars})`,
        count: sql<number>`count(*)::int`,
      })
      .from(ranked)
      .where(lte(ranked.position, DRIVER_RATING_WINDOW))
      .groupBy(ranked.userId);
    return new Map(
      rows.map((r) => [
        r.userId,
        { average: Math.round((Number(r.sum) / r.count) * 100) / 100, count: r.count },
      ]),
    );
  }

  /**
   * Who is late paying the platform. It notes since when each driver has owed something (the hourly
   * check is the clock), and clears it when the debt is paid. A payment confirmed or reported
   * within the grace days keeps a driver on time.
   */
  private async lateness(
    userIds: string[],
    settings: DriverLevelSettings,
    now = new Date(),
  ): Promise<Map<string, { late: boolean; owingSince: Date | null }>> {
    const db = this.database.db;
    const result = new Map<string, { late: boolean; owingSince: Date | null }>();
    const [statuses, reports] = await Promise.all([
      db
        .select({ userId: driverLevelStatus.userId, debtSince: driverLevelStatus.debtSince })
        .from(driverLevelStatus)
        .where(inArray(driverLevelStatus.userId, userIds)),
      db
        .select({
          userId: driverDebtReports.userId,
          status: driverDebtReports.status,
          at: sql<Date>`coalesce(${driverDebtReports.reviewedAt}, ${driverDebtReports.createdAt})`,
        })
        .from(driverDebtReports)
        .where(
          and(
            inArray(driverDebtReports.userId, userIds),
            inArray(driverDebtReports.status, ['reported', 'confirmed']),
          ),
        ),
    ]);
    const since = new Map(statuses.map((s) => [s.userId, s.debtSince]));
    for (const userId of userIds) {
      const owing = (await this.debts.debts(userId)).some((d) => Number(d.amount) > 0);
      const known = since.get(userId) ?? null;
      const owingSince = owing ? (known ?? now) : null;
      const mine = reports.filter((r) => r.userId === userId);
      const confirmed = mine
        .filter((r) => r.status === 'confirmed')
        .map((r) => new Date(r.at).getTime());
      result.set(userId, {
        owingSince,
        late: isLate(
          {
            punctualPayments: settings.punctualPayments,
            graceDays: settings.paymentGraceDays,
            owingSince,
            lastPaymentAt: confirmed.length ? new Date(Math.max(...confirmed)) : null,
            paymentWaiting: mine.some((r) => r.status === 'reported'),
          },
          now,
        ),
      });
    }
    return result;
  }

  // --- Placement ------------------------------------------------------------------------------

  /**
   * Recomputes the placement of these drivers and logs every change of level; returns their
   * numbers.
   */
  async evaluate(userIds: string[]): Promise<Map<string, DriverMetrics>> {
    if (!userIds.length) return new Map();
    const ladder = await this.ladder();
    const settings = await this.settings();
    const lateness = await this.lateness(userIds, settings);
    const metrics = await this.metrics(
      userIds,
      new Map([...lateness].map(([id, l]) => [id, l.late])),
      settings.documentsUpToDate,
    );
    const names = new Map(ladder.map((l) => [l.id, l.name]));
    const rank = new Map(ladder.map((l, i) => [l.id, i]));
    const moved: { userId: string; levelId: string | null; from: string | null }[] = [];
    for (const userId of userIds) {
      const m = metrics.get(userId)!;
      const index = levelIndexFor(
        ladder.map((l) => toConfig(l)),
        m,
      );
      const levelId = index === null ? null : ladder[index]!.id;
      const snapshot = {
        trips: m.trips,
        months: m.months,
        ratingAverage: m.rating.average === null ? null : m.rating.average.toFixed(2),
        ratingCount: m.rating.count,
        debtSince: lateness.get(userId)?.owingSince ?? null,
        evaluatedAt: new Date(),
      };
      await this.database.db.transaction(async (tx) => {
        const [first] = await tx
          .insert(driverLevelStatus)
          .values({ userId, levelId, ...snapshot })
          .onConflictDoNothing()
          .returning({ userId: driverLevelStatus.userId });
        if (first) {
          await tx.insert(driverLevelChanges).values({
            userId,
            fromName: null,
            toName: levelId ? names.get(levelId)! : null,
            held: heldReason(m),
          });
          return;
        }
        const [before] = await tx
          .select({ levelId: driverLevelStatus.levelId })
          .from(driverLevelStatus)
          .where(eq(driverLevelStatus.userId, userId))
          .for('update');
        const changed = before !== undefined && before.levelId !== levelId;
        await tx
          .update(driverLevelStatus)
          .set({ levelId, ...snapshot, ...(changed ? { since: new Date() } : {}) })
          .where(eq(driverLevelStatus.userId, userId));
        if (changed) {
          await tx.insert(driverLevelChanges).values({
            userId,
            fromName: before.levelId ? (names.get(before.levelId) ?? null) : null,
            toName: levelId ? names.get(levelId)! : null,
            held: heldReason(m),
          });
          moved.push({ userId, levelId, from: before.levelId });
        }
      });
    }
    // Told after the change is saved, never inside its transaction (ADR-026).
    for (const change of moved) {
      const to = ladder.find((l) => l.id === change.levelId);
      if (!to) continue;
      const up = (rank.get(change.levelId!) ?? 0) > (rank.get(change.from ?? '') ?? -1);
      const held = heldReason(metrics.get(change.userId)!);
      this.notifications.send({
        kind: 'driver_level_changed',
        userIds: [change.userId],
        app: 'transport',
        text: (m) => m.driverLevelChanged(to.name, up, up ? null : held, to.benefits),
      });
    }
    return metrics;
  }

  /** Places every independent driver, and forgets people who no longer drive for the platform. */
  async sweep(): Promise<void> {
    const drivers = await this.independentDrivers();
    await this.evaluate(drivers);
    await this.database.db
      .delete(driverLevelStatus)
      .where(drivers.length ? notInArray(driverLevelStatus.userId, drivers) : sql`true`);
  }

  // --- Reading --------------------------------------------------------------------------------

  /** The driver's level and what the next one asks; 404 for drivers who are not independents. */
  async mine(userId: string): Promise<MyDriverLevel> {
    if (!(await this.independentDrivers()).includes(userId)) {
      throw new ApiException('NOT_FOUND', 'Not an independent driver', HttpStatus.NOT_FOUND);
    }
    const metrics = (await this.evaluate([userId])).get(userId)!;
    const financing = (await this.settings()).financingEnabled;
    const ladder = await this.ladder();
    const [status] = await this.database.db
      .select()
      .from(driverLevelStatus)
      .where(eq(driverLevelStatus.userId, userId));
    const history = await this.database.db
      .select()
      .from(driverLevelChanges)
      .where(eq(driverLevelChanges.userId, userId))
      .orderBy(desc(driverLevelChanges.createdAt))
      .limit(DRIVER_LEVEL_HISTORY_LIMIT);
    const index = ladder.findIndex((l) => l.id === status?.levelId);
    const current = index >= 0 ? ladder[index]! : null;
    const next = index >= 0 ? ladder[index + 1] : undefined;
    return {
      level: current
        ? {
            id: current.id,
            name: current.name,
            position: index,
            benefits: current.benefits,
            since: status!.since.toISOString(),
            commissionDiscount: current.commissionDiscount,
            ...(financing
              ? { financing: current.financing, advanceLimit: current.advanceLimit }
              : {}),
          }
        : null,
      next: next
        ? {
            name: next.name,
            benefits: next.benefits,
            progress: progressFor(toConfig(next), metrics),
            commissionDiscount: next.commissionDiscount,
            ...(financing ? { financing: next.financing, advanceLimit: next.advanceLimit } : {}),
          }
        : null,
      held: heldReason(metrics),
      projection: next ? projectNext(toConfig(next), metrics, todayInVenezuela()) : null,
      history: history.map((h) => ({
        from: h.fromName,
        to: h.toName,
        at: h.createdAt.toISOString(),
      })),
      ladder: ladder.map((l) => l.name),
      metrics,
    };
  }

  /** Every independent driver with their level and numbers, highest level first. */
  async drivers(): Promise<AdminDriverLevelRow[]> {
    const ids = await this.independentDrivers();
    const metrics = await this.evaluate(ids);
    if (!ids.length) return [];
    const financing = (await this.settings()).financingEnabled;
    const [people, statuses, ladder] = await Promise.all([
      this.database.db.select().from(users).where(inArray(users.id, ids)),
      this.database.db
        .select()
        .from(driverLevelStatus)
        .where(inArray(driverLevelStatus.userId, ids)),
      this.ladder(),
    ]);
    const rank = new Map(ladder.map((l, i) => [l.id, i]));
    const status = new Map(statuses.map((s) => [s.userId, s]));
    return people
      .map((u) => {
        const s = status.get(u.id);
        return {
          userId: u.id,
          name: [u.firstName, u.lastName].filter(Boolean).join(' ') || u.email || '—',
          level: s?.levelId ? (ladder.find((l) => l.id === s.levelId)?.name ?? null) : null,
          since: s?.since.toISOString() ?? null,
          metrics: metrics.get(u.id)!,
          held: heldReason(metrics.get(u.id)!),
          rank: s?.levelId ? (rank.get(s.levelId) ?? -1) : -1,
          ...(financing
            ? { financingEligible: ladder.find((l) => l.id === s?.levelId)?.financing ?? false }
            : {}),
        };
      })
      .sort((a, b) => b.rank - a.rank || b.metrics.trips - a.metrics.trips)
      .map(({ rank: _rank, ...row }) => row);
  }
}
