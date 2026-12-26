import {
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from '@nestjs/common';
import {
  addDaysIso,
  EXPENSE_MATCH_DAYS,
  SHARED_EXPENSE_WINDOW_DAYS,
  toNetworkIso,
} from '@vtp/shared-types';
import { and, eq, gte, isNotNull, isNull, notExists, sql } from 'drizzle-orm';
import { AppConfigService } from '../../config/app-config.service.js';
import { DatabaseService } from '../../database/database.service.js';
import { trips } from '../bookings/bookings.schema.js';
import { driverExpenses } from '../driver-tools/driver-tools.schema.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { looksLikeSameExpense } from './expense-match.js';
import { vehicles } from './fleet.schema.js';
import { VehicleExpensesService } from './vehicle-expenses.service.js';
import { expenseDuplicateDigests, vehicleExpenses } from './vehicle-expenses.schema.js';

const CHECK_EVERY_MS = 60 * 60_000;

/** The Monday on or before a Venezuelan day. */
function mondayOf(day: string): string {
  const weekday = new Date(`${day}T00:00:00Z`).getUTCDay();
  return addDaysIso(day, -((weekday + 6) % 7));
}

/**
 * Once a week reminds who runs each company's money which vehicles have costs that look like
 * ones drivers shared and nobody linked or dismissed (ADR-297). An hourly check marks each
 * organization and week in `expense_duplicate_digests` with `on conflict do nothing`, so it goes
 * out once even with several API instances, and a server that was down on Monday still sends it.
 */
@Injectable()
export class ExpenseDuplicatesDigestService
  implements OnApplicationBootstrap, OnApplicationShutdown
{
  private readonly logger = new Logger(ExpenseDuplicatesDigestService.name);
  private timer: NodeJS.Timeout | undefined;

  constructor(
    private readonly database: DatabaseService,
    private readonly config: AppConfigService,
    private readonly expenses: VehicleExpensesService,
    private readonly notifications: NotificationsService,
  ) {}

  onApplicationBootstrap(): void {
    // Tests call run() themselves.
    if (this.config.get('NODE_ENV') === 'test') return;
    this.timer = setInterval(() => {
      this.run().catch((error: unknown) =>
        this.logger.error(`Expense duplicates reminder failed: ${(error as Error).message}`),
      );
    }, CHECK_EVERY_MS);
    this.timer.unref();
  }

  onApplicationShutdown(): void {
    clearInterval(this.timer);
  }

  /** Sends this week's reminders that are still due; returns how many organizations were told. */
  async run(now = new Date()): Promise<number> {
    const today = toNetworkIso(now).slice(0, 10);
    const weekStart = mondayOf(today);
    const since = addDaysIso(today, -SHARED_EXPENSE_WINDOW_DAYS);
    const candidates = await this.database.db
      .selectDistinct({ organizationId: vehicleExpenses.organizationId })
      .from(vehicleExpenses)
      .where(
        and(
          isNull(vehicleExpenses.coversDriverExpenseId),
          isNull(vehicleExpenses.duplicateReviewedAt),
          gte(vehicleExpenses.spentOn, since),
        ),
      );
    let told = 0;
    for (const { organizationId } of candidates) {
      const plates = await this.platesWithDuplicates(organizationId, since);
      if (plates.length === 0) continue;
      const [marked] = await this.database.db
        .insert(expenseDuplicateDigests)
        .values({ organizationId, weekStart })
        .onConflictDoNothing()
        .returning({ organizationId: expenseDuplicateDigests.organizationId });
      if (!marked) continue;
      this.notifications.send({
        kind: 'expense_duplicate',
        userIds: await this.expenses.managerIds(organizationId),
        app: 'transport',
        text: (m) => m.expenseDuplicatesWeekly(plates),
        reference: { key: 'organizationId', id: organizationId },
      });
      told += 1;
    }
    return told;
  }

  /** Plates of the vehicles with an unlinked, undismissed company cost that looks like a shared one. */
  async platesWithDuplicates(organizationId: string, since: string): Promise<string[]> {
    const db = this.database.db;
    const own = await db
      .select({
        vehicleId: vehicleExpenses.vehicleId,
        plate: vehicles.plate,
        kind: vehicleExpenses.kind,
        currency: vehicleExpenses.currency,
        amount: vehicleExpenses.amount,
        spentOn: vehicleExpenses.spentOn,
      })
      .from(vehicleExpenses)
      .innerJoin(vehicles, eq(vehicles.id, vehicleExpenses.vehicleId))
      .where(
        and(
          eq(vehicleExpenses.organizationId, organizationId),
          isNull(vehicleExpenses.coversDriverExpenseId),
          isNull(vehicleExpenses.duplicateReviewedAt),
          gte(vehicleExpenses.spentOn, since),
        ),
      )
      .limit(5000);
    if (own.length === 0) return [];
    const shared = await db
      .select({
        vehicleId: trips.vehicleId,
        kind: driverExpenses.kind,
        currency: driverExpenses.currency,
        amount: driverExpenses.amount,
        spentOn: driverExpenses.spentOn,
      })
      .from(driverExpenses)
      .innerJoin(trips, eq(trips.id, driverExpenses.tripId))
      .where(
        and(
          eq(driverExpenses.sharedWithOrganization, true),
          eq(trips.organizationId, organizationId),
          isNotNull(trips.vehicleId),
          gte(driverExpenses.spentOn, addDaysIso(since, -EXPENSE_MATCH_DAYS)),
          notExists(
            db
              .select({ one: sql`1` })
              .from(vehicleExpenses)
              .where(eq(vehicleExpenses.coversDriverExpenseId, driverExpenses.id)),
          ),
        ),
      )
      .limit(5000);
    return [
      ...new Set(
        own
          .filter((c) =>
            shared.some((s) => s.vehicleId === c.vehicleId && looksLikeSameExpense(c, s)),
          )
          .map((c) => c.plate),
      ),
    ].sort((a, b) => a.localeCompare(b));
  }
}
