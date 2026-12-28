import {
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from '@nestjs/common';
import {
  addDaysIso,
  formatPaymentAmount,
  ORGANIZATION_ROLES,
  rolesWith,
  toNetworkIso,
} from '@vtp/shared-types';
import { and, eq, inArray } from 'drizzle-orm';
import { AppConfigService } from '../../config/app-config.service.js';
import { DatabaseService } from '../../database/database.service.js';
import { vehicleSplitRules } from '../fleet/vehicle-split.schema.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { memberships } from '../organizations/organizations.schema.js';
import { driverBalanceDigests } from './reports.schema.js';
import { ReportsService } from './reports.service.js';

const CHECK_EVERY_MS = 60 * 60_000;
/** Not at midnight: the first check of the week at or after this Venezuelan hour. */
const FROM_HOUR = 8;

/** The Monday on or before a Venezuelan day. */
function mondayOf(day: string): string {
  const weekday = new Date(`${day}T00:00:00Z`).getUTCDay();
  return addDaysIso(day, -((weekday + 6) % 7));
}

/**
 * Once a week tells who runs each company's money which vehicles have a driver account in the
 * red: what the driver owes after the sharing rule and the advances (ADR-339). An hourly check
 * marks each organization and week in `driver_balance_digests` with `on conflict do nothing`
 * before reading the balances, so it is computed once per week even with several API instances.
 */
@Injectable()
export class DriverBalanceDigestService implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(DriverBalanceDigestService.name);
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
        this.logger.error(`Driver balance note failed: ${(error as Error).message}`),
      );
    }, CHECK_EVERY_MS);
    this.timer.unref();
  }

  onApplicationShutdown(): void {
    clearInterval(this.timer);
  }

  /** Sends this week's notes that are still due; returns how many organizations were told. */
  async run(now = new Date()): Promise<number> {
    const network = toNetworkIso(now);
    if (Number(network.slice(11, 13)) < FROM_HOUR) return 0;
    const today = network.slice(0, 10);
    const weekStart = mondayOf(today);
    const candidates = await this.database.db
      .selectDistinct({ organizationId: vehicleSplitRules.organizationId })
      .from(vehicleSplitRules);
    let told = 0;
    for (const { organizationId } of candidates) {
      const [marked] = await this.database.db
        .insert(driverBalanceDigests)
        .values({ organizationId, weekStart })
        .onConflictDoNothing()
        .returning({ organizationId: driverBalanceDigests.organizationId });
      if (!marked) continue;
      const close = await this.reports.dayClose(organizationId, today);
      const items = close.units
        .filter((u) => u.split && u.plate)
        .map((u) => ({
          plate: u.plate!,
          owed: u
            .split!.accumulated.filter((a) => Number(a.amount) < 0)
            .map((a) => formatPaymentAmount(a.amount.slice(1), a.currency))
            .join(' + '),
        }))
        .filter((i) => i.owed)
        .sort((a, b) => a.plate.localeCompare(b.plate));
      if (items.length === 0) continue;
      this.notifications.send({
        kind: 'driver_balance_owed',
        userIds: await this.managerIds(organizationId),
        app: 'transport',
        text: (m) => m.driverBalanceOwed(items),
        reference: { key: 'organizationId', id: organizationId },
      });
      told += 1;
    }
    return told;
  }

  /** Whoever handles the organization's money: the owner and the roles with `finance.manage`. */
  private async managerIds(organizationId: string): Promise<string[]> {
    const managers = [...new Set(['owner' as const, ...rolesWith('finance.manage')])].filter(
      (role) => (ORGANIZATION_ROLES as readonly string[]).includes(role),
    );
    const rows = await this.database.db
      .select({ userId: memberships.userId })
      .from(memberships)
      .where(
        and(eq(memberships.organizationId, organizationId), inArray(memberships.role, managers)),
      );
    return rows.map((r) => r.userId);
  }
}
