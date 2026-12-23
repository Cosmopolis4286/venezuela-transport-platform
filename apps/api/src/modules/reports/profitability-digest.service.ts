import {
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from '@nestjs/common';
import { ORGANIZATION_ROLES, rolesWith, toNetworkIso } from '@vtp/shared-types';
import { and, eq, gte, inArray, lte } from 'drizzle-orm';
import { AppConfigService } from '../../config/app-config.service.js';
import { DatabaseService } from '../../database/database.service.js';
import { trips } from '../bookings/bookings.schema.js';
import { driverExpenses } from '../driver-tools/driver-tools.schema.js';
import { addDays } from '../network/departures.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { memberships } from '../organizations/organizations.schema.js';
import { reportRange, ReportsService } from './reports.service.js';
import { profitabilityDigests } from './reports.schema.js';

const CHECK_EVERY_MS = 60 * 60_000;

/** The Monday on or before a Venezuelan day. */
function mondayOf(day: string): string {
  const weekday = new Date(`${day}T00:00:00Z`).getUTCDay();
  return addDays(day, -((weekday + 6) % 7));
}

/**
 * Once a week tells who runs each company which routes lost money last week, counting only the
 * costs drivers chose to share (ADR-200). An hourly check marks each organization and week in
 * `profitability_digests` with `on conflict do nothing`, so the note goes out once even with
 * several API instances, and a server that was down on Monday still sends it later that week.
 */
@Injectable()
export class ProfitabilityDigestService implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(ProfitabilityDigestService.name);
  private timer: NodeJS.Timeout | undefined;

  constructor(
    private readonly database: DatabaseService,
    private readonly config: AppConfigService,
    private readonly reports: ReportsService,
    private readonly notifications: NotificationsService,
  ) {}

  onApplicationBootstrap(): void {
    // Tests call run() themselves.
    if (this.config.get('NODE_ENV') === 'test') return;
    this.timer = setInterval(() => {
      this.run().catch((error: unknown) =>
        this.logger.error(`Profitability digest failed: ${(error as Error).message}`),
      );
    }, CHECK_EVERY_MS);
    this.timer.unref();
  }

  onApplicationShutdown(): void {
    clearInterval(this.timer);
  }

  /** Sends this week's notes that are still due; returns how many organizations were told. */
  async run(now = new Date()): Promise<number> {
    const today = toNetworkIso(now).slice(0, 10);
    const weekStart = mondayOf(today);
    const range = reportRange(addDays(weekStart, -7), addDays(weekStart, -1));
    const candidates = await this.database.db
      .selectDistinct({ organizationId: trips.organizationId })
      .from(driverExpenses)
      .innerJoin(trips, eq(trips.id, driverExpenses.tripId))
      .where(
        and(
          eq(driverExpenses.sharedWithOrganization, true),
          gte(trips.serviceDate, range.from),
          lte(trips.serviceDate, range.to),
        ),
      );
    let told = 0;
    for (const { organizationId } of candidates) {
      const [marked] = await this.database.db
        .insert(profitabilityDigests)
        .values({ organizationId, weekStart })
        .onConflictDoNothing()
        .returning({ organizationId: profitabilityDigests.organizationId });
      if (!marked) continue;
      const report = await this.reports.profitability(organizationId, range);
      const losing = losingRoutes(report.trips);
      if (losing.length === 0) continue;
      const managers = [...new Set(['owner' as const, ...rolesWith('finance.manage')])].filter(
        (role) => (ORGANIZATION_ROLES as readonly string[]).includes(role),
      );
      const userIds = (
        await this.database.db
          .select({ userId: memberships.userId })
          .from(memberships)
          .where(
            and(
              eq(memberships.organizationId, organizationId),
              inArray(memberships.role, managers),
            ),
          )
      ).map((m) => m.userId);
      this.notifications.send({
        kind: 'profitability_weekly',
        userIds,
        app: 'transport',
        email: true,
        text: (m) => m.profitabilityWeekly(losing),
        reference: { key: 'organizationId', id: organizationId },
      });
      told += 1;
    }
    return told;
  }
}

/**
 * Names of the routes whose departures with shared costs earned less than those costs in some
 * currency, summed over the week.
 */
export function losingRoutes(
  rows: readonly { routeName: string; net: { currency: string; amount: string }[] }[],
): string[] {
  const totals = new Map<string, Map<string, number>>();
  for (const row of rows) {
    const byCurrency = totals.get(row.routeName) ?? new Map<string, number>();
    for (const n of row.net) {
      byCurrency.set(n.currency, (byCurrency.get(n.currency) ?? 0) + Number(n.amount));
    }
    totals.set(row.routeName, byCurrency);
  }
  return [...totals.entries()]
    .filter(([, byCurrency]) => [...byCurrency.values()].some((v) => v < 0))
    .map(([name]) => name)
    .sort((a, b) => a.localeCompare(b));
}
