import {
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from '@nestjs/common';
import {
  addDaysIso,
  PLATFORM_ROLES,
  platformRoleHasPermission,
  toNetworkIso,
} from '@vtp/shared-types';
import { inArray } from 'drizzle-orm';
import { AppConfigService } from '../../config/app-config.service.js';
import { DatabaseService } from '../../database/database.service.js';
import { users } from '../identity/identity.schema.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { goalDigests } from './goals.schema.js';
import { GoalsService } from './goals.service.js';

const CHECK_EVERY_MS = 60 * 60_000;

/** The Monday on or before a Venezuelan day. */
function mondayOf(day: string): string {
  const weekday = new Date(`${day}T00:00:00Z`).getUTCDay();
  return addDaysIso(day, -((weekday + 6) % 7));
}

/**
 * Once a week tells the staff who can see the goals which figures are behind and which
 * milestones are past their date (ADR-303). An hourly check marks the week in `goal_digests`
 * with `on conflict do nothing`, so the note goes out once even with several API instances, and
 * a server that was down on Monday still sends it later that week. Nothing late: no note.
 */
@Injectable()
export class GoalsDigestService implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(GoalsDigestService.name);
  private timer: NodeJS.Timeout | undefined;

  constructor(
    private readonly database: DatabaseService,
    private readonly config: AppConfigService,
    private readonly goals: GoalsService,
    private readonly notifications: NotificationsService,
  ) {}

  onApplicationBootstrap(): void {
    // Tests call run() themselves.
    if (this.config.get('NODE_ENV') === 'test') return;
    this.timer = setInterval(() => {
      this.run().catch((error: unknown) =>
        this.logger.error(`Goals digest failed: ${(error as Error).message}`),
      );
    }, CHECK_EVERY_MS);
    this.timer.unref();
  }

  onApplicationShutdown(): void {
    clearInterval(this.timer);
  }

  /** Sends this week's note if it is still due; returns how many people were told. */
  async run(now = new Date()): Promise<number> {
    const today = toNetworkIso(now).slice(0, 10);
    const all = await this.goals.list(today);
    const behind = all.filter((g) => g.progress?.state === 'behind').map((g) => g.title);
    const overdue = all.filter((g) => g.overdue).map((g) => g.title);
    if (behind.length === 0 && overdue.length === 0) return 0;
    const [marked] = await this.database.db
      .insert(goalDigests)
      .values({ weekStart: mondayOf(today) })
      .onConflictDoNothing()
      .returning({ weekStart: goalDigests.weekStart });
    if (!marked) return 0;
    const roles = PLATFORM_ROLES.filter((r) => platformRoleHasPermission(r, 'goals.view'));
    const userIds = (
      await this.database.db
        .select({ id: users.id })
        .from(users)
        .where(inArray(users.platformRole, roles))
    ).map((u) => u.id);
    this.notifications.send({
      kind: 'goals_weekly',
      userIds,
      app: 'transport',
      email: true,
      text: (m) => m.goalsWeekly(behind, overdue),
    });
    return userIds.length;
  }
}
