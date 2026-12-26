import { HttpStatus, Injectable } from '@nestjs/common';
import {
  GOAL_MONEY_METRICS,
  MAX_GOAL_TARGET,
  todayInVenezuela,
  type CreateGoalRequest,
  type Goal,
  type GoalPeriod,
  type PlatformMetrics,
  type UpdateGoalRequest,
} from '@vtp/shared-types';
import { eq } from 'drizzle-orm';
import { ApiException } from '../../common/errors/api.exception.js';
import { DatabaseService } from '../../database/database.service.js';
import { AuditService } from '../audit/audit.service.js';
import type { Authenticated, RequestMeta } from '../identity/sessions.service.js';
import { reportRange, ReportsService } from '../reports/reports.service.js';
import { metricValue, periodBounds, progressOf, sortGoals } from './goal-progress.js';
import { goals, type GoalRow } from './goals.schema.js';

const invalid = (message: string) =>
  new ApiException('VALIDATION_FAILED', message, HttpStatus.BAD_REQUEST);
const notFound = () => new ApiException('NOT_FOUND', 'Goal not found', HttpStatus.NOT_FOUND);

/** The platform's goals, with the figure ones measured from the platform metrics (ADR-303). */
@Injectable()
export class GoalsService {
  constructor(
    private readonly database: DatabaseService,
    private readonly reports: ReportsService,
    private readonly audit: AuditService,
  ) {}

  /** Every goal, behind schedule first. Reads the platform metrics once per period in use. */
  async list(today = todayInVenezuela()): Promise<Goal[]> {
    const rows = await this.database.db.select().from(goals);
    const metrics = new Map<GoalPeriod, PlatformMetrics>();
    for (const period of new Set(rows.flatMap((r) => (r.period ? [r.period] : [])))) {
      const { from, to } = periodBounds(period, today);
      metrics.set(period, await this.reports.platform(reportRange(from, to)));
    }
    return sortGoals(rows.map((row) => toGoal(row, metrics, today)));
  }

  async create(input: CreateGoalRequest, auth: Authenticated, meta: RequestMeta): Promise<Goal> {
    const title = input.title.trim();
    if (title.length < 3) throw invalid('The title is too short');
    let values: Partial<GoalRow>;
    if (input.kind === 'metric') {
      if (!input.metric || !input.period || !input.target)
        throw invalid('A figure goal needs the figure, the period and the target');
      const money = GOAL_MONEY_METRICS.includes(input.metric);
      if (money && !input.currency) throw invalid('Choose the currency for a goal in money');
      if (!money && input.currency) throw invalid('Only goals in money have a currency');
      if (input.dueOn) throw invalid('A figure goal has no due date');
      values = {
        metric: input.metric,
        period: input.period,
        target: this.target(input.target),
        currency: money ? input.currency! : null,
      };
    } else {
      if (input.metric || input.target || input.currency || input.period)
        throw invalid('A milestone has no figure, target, currency or period');
      values = { status: 'pending', dueOn: input.dueOn ?? null };
    }
    const [row] = await this.database.db
      .insert(goals)
      .values({
        kind: input.kind,
        title,
        note: input.note?.trim() || null,
        createdByUserId: auth.user.id,
        ...values,
      })
      .returning();
    await this.audit.record({
      action: 'goal.created',
      actorUserId: auth.user.id,
      targetType: 'goal',
      targetId: row!.id,
      ip: meta.ip,
      metadata: { kind: input.kind, title },
    });
    return this.one(row!.id);
  }

  async update(
    id: string,
    input: UpdateGoalRequest,
    auth: Authenticated,
    meta: RequestMeta,
  ): Promise<Goal> {
    const [row] = await this.database.db.select().from(goals).where(eq(goals.id, id));
    if (!row) throw notFound();
    const metric = row.kind === 'metric';
    if (!metric && (input.target !== undefined || input.period !== undefined))
      throw invalid('A milestone has no target or period');
    if (metric && (input.status !== undefined || input.dueOn !== undefined))
      throw invalid('A figure goal has no status or due date');
    const title = input.title?.trim();
    if (title !== undefined && title.length < 3) throw invalid('The title is too short');
    await this.database.db
      .update(goals)
      .set({
        ...(title !== undefined ? { title } : {}),
        ...(input.note !== undefined ? { note: input.note?.trim() || null } : {}),
        ...(input.target !== undefined ? { target: this.target(input.target) } : {}),
        ...(input.period !== undefined ? { period: input.period } : {}),
        ...(input.status !== undefined ? { status: input.status } : {}),
        ...(input.dueOn !== undefined ? { dueOn: input.dueOn } : {}),
        updatedAt: new Date(),
      })
      .where(eq(goals.id, id));
    await this.audit.record({
      action: 'goal.updated',
      actorUserId: auth.user.id,
      targetType: 'goal',
      targetId: id,
      ip: meta.ip,
      metadata: { changed: Object.keys(input) },
    });
    return this.one(id);
  }

  async remove(id: string, auth: Authenticated, meta: RequestMeta): Promise<void> {
    const [row] = await this.database.db.delete(goals).where(eq(goals.id, id)).returning();
    if (!row) throw notFound();
    await this.audit.record({
      action: 'goal.deleted',
      actorUserId: auth.user.id,
      targetType: 'goal',
      targetId: id,
      ip: meta.ip,
      metadata: { title: row.title },
    });
  }

  private async one(id: string): Promise<Goal> {
    const found = (await this.list()).find((g) => g.id === id);
    if (!found) throw notFound();
    return found;
  }

  private target(value: string): string {
    const n = Number(value);
    if (!(n > 0) || n > MAX_GOAL_TARGET) throw invalid('The target must be greater than zero');
    return n.toFixed(2);
  }
}

function toGoal(row: GoalRow, metrics: Map<GoalPeriod, PlatformMetrics>, today: string): Goal {
  const found = row.period ? metrics.get(row.period) : undefined;
  const progress =
    row.kind === 'metric' && row.metric && row.period && row.target && found
      ? progressOf({
          metric: row.metric,
          current: metricValue(row.metric, row.currency, found),
          target: Number(row.target),
          ...periodBounds(row.period, today),
          today,
        })
      : null;
  return {
    id: row.id,
    kind: row.kind,
    title: row.title,
    note: row.note,
    metric: row.metric,
    currency: row.currency,
    period: row.period,
    target: row.target,
    status: row.status,
    dueOn: row.dueOn,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    progress,
    overdue: row.kind === 'milestone' && row.status !== 'done' && !!row.dueOn && row.dueOn < today,
  };
}
