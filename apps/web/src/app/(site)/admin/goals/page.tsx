import {
  formatPaymentAmount,
  GOAL_METRIC_LABELS,
  GOAL_METRICS,
  GOAL_MONEY_METRICS,
  GOAL_PERIOD_LABELS,
  GOAL_PERIODS,
  CURRENCIES,
  MAX_GOAL_NOTE_LENGTH,
  MAX_GOAL_TITLE_LENGTH,
  MILESTONE_STATUS_LABELS,
  MILESTONE_STATUSES,
  userHasPermission,
  type Goal,
} from '@vtp/shared-types';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { PageTitle } from '@/components/layout/page-header';
import { PortalStat, PortalStats } from '@/components/layout/portal-stat';
import { ActionForm, SubmitButton } from '@/components/portal/action-form';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardTitle } from '@/components/ui/card';
import { Input, Select } from '@/components/ui/input';
import { Field } from '@/components/ui/label';
import { LoadingBlock } from '@/components/ui/loading-block';
import { formatDate } from '@/lib/labels';
import { apiFetch } from '@/lib/server/api';
import { requirePlatformPermission } from '@/lib/server/session';
import {
  changeGoalTarget,
  changeMilestoneStatus,
  createFigureGoal,
  createMilestone,
  removeGoal,
} from './actions';

export const metadata: Metadata = { title: 'Metas' };

const STATE_LABELS = {
  reached: ['Cumplida', 'success'],
  on_track: ['Va bien', 'teal'],
  behind: ['Atrasada', 'warning'],
} as const;

/** «USD 120,00» for money goals and plain numbers for the rest. */
function figure(goal: Goal, value: string): string {
  return goal.currency
    ? formatPaymentAmount(value, goal.currency)
    : Number(value).toLocaleString('es-VE');
}

export default function GoalsPage() {
  return (
    <Suspense fallback={<LoadingBlock />}>
      <Goals />
    </Suspense>
  );
}

/**
 * What the platform wants to reach (ADR-303): figures measured by the system from the platform
 * metrics, and strategic milestones marked by hand. `goals.manage` edits; `goals.view` reads.
 */
async function Goals() {
  const user = await requirePlatformPermission('goals.view');
  const canManage = userHasPermission(user, 'goals.manage');
  const goals = await apiFetch<Goal[]>('/admin/goals');
  const behind = goals.filter((g) => g.progress?.state === 'behind').length;
  const reached = goals.filter((g) => g.progress?.state === 'reached').length;
  const overdue = goals.filter((g) => g.overdue).length;
  return (
    <>
      <div className="flex flex-col gap-2">
        <Link href="/admin" className="text-sm text-muted-foreground hover:underline">
          ← Administración
        </Link>
        <PageTitle>Metas</PageTitle>
        <p className="text-sm text-muted-foreground">
          Lo que queremos lograr con la plataforma. Las metas con cifra se miden solas con las
          métricas del mes o del trimestre en curso (el dinero se mide en la moneda elegida, nunca
          se suman dólares con bolívares); los hitos los marca una persona. Cada lunes se avisa de
          lo que va atrasado.
        </p>
      </div>
      <PortalStats>
        <PortalStat
          label="Atrasadas"
          value={behind}
          tone={behind ? 'warning' : 'default'}
          note="Metas con cifra"
        />
        <PortalStat label="Cumplidas" value={reached} note="Metas con cifra" />
        <PortalStat
          label="Hitos vencidos"
          value={overdue}
          tone={overdue ? 'warning' : 'default'}
          note="Pasó la fecha y no están cumplidos"
        />
      </PortalStats>
      {goals.length === 0 ? (
        <Card>
          <CardContent className="p-6 text-sm text-muted-foreground">
            Todavía no hay metas.{canManage ? ' Crea la primera abajo.' : ''}
          </CardContent>
        </Card>
      ) : (
        <ul className="flex flex-col gap-3">
          {goals.map((goal) => (
            <li key={goal.id}>
              <GoalCard goal={goal} canManage={canManage} />
            </li>
          ))}
        </ul>
      )}
      {canManage ? (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card>
            <CardContent className="flex flex-col gap-3 p-6">
              <CardTitle>Nueva meta con cifra</CardTitle>
              <CardDescription>
                Elige qué medir y cuánto queremos lograr en el período en curso.
              </CardDescription>
              <ActionForm action={createFigureGoal} resetOnSuccess>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="Nombre de la meta" htmlFor="figure-title">
                    <Input
                      id="figure-title"
                      name="title"
                      required
                      maxLength={MAX_GOAL_TITLE_LENGTH}
                    />
                  </Field>
                  <Field label="Qué se mide" htmlFor="figure-metric">
                    <Select id="figure-metric" name="metric" defaultValue="commission">
                      {GOAL_METRICS.map((metric) => (
                        <option key={metric} value={metric}>
                          {GOAL_METRIC_LABELS[metric]}
                        </option>
                      ))}
                    </Select>
                  </Field>
                  <Field label="Período" htmlFor="figure-period">
                    <Select id="figure-period" name="period" defaultValue="month">
                      {GOAL_PERIODS.map((period) => (
                        <option key={period} value={period}>
                          {GOAL_PERIOD_LABELS[period]}
                        </option>
                      ))}
                    </Select>
                  </Field>
                  <Field label="Meta (cuánto)" htmlFor="figure-target">
                    <Input id="figure-target" name="target" inputMode="decimal" required />
                  </Field>
                  <Field
                    label={`Moneda (solo si mide dinero: ${GOAL_MONEY_METRICS.map((m) => GOAL_METRIC_LABELS[m]).join(' o ')})`}
                    htmlFor="figure-currency"
                  >
                    <Select id="figure-currency" name="currency" defaultValue="">
                      <option value="">No aplica</option>
                      {CURRENCIES.map((currency) => (
                        <option key={currency} value={currency}>
                          {currency}
                        </option>
                      ))}
                    </Select>
                  </Field>
                  <Field label="Nota (opcional)" htmlFor="figure-note">
                    <Input id="figure-note" name="note" maxLength={MAX_GOAL_NOTE_LENGTH} />
                  </Field>
                </div>
                <SubmitButton size="sm">Crear meta</SubmitButton>
              </ActionForm>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="flex flex-col gap-3 p-6">
              <CardTitle>Nuevo hito</CardTitle>
              <CardDescription>
                Algo estratégico sin cifra, como abrir una zona o cerrar la revisión legal.
              </CardDescription>
              <ActionForm action={createMilestone} resetOnSuccess>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="Qué hay que lograr" htmlFor="milestone-title">
                    <Input
                      id="milestone-title"
                      name="title"
                      required
                      maxLength={MAX_GOAL_TITLE_LENGTH}
                    />
                  </Field>
                  <Field label="Fecha límite (opcional)" htmlFor="milestone-due">
                    <Input id="milestone-due" type="date" name="dueOn" />
                  </Field>
                  <Field label="Nota (opcional)" htmlFor="milestone-note">
                    <Input id="milestone-note" name="note" maxLength={MAX_GOAL_NOTE_LENGTH} />
                  </Field>
                </div>
                <SubmitButton size="sm">Crear hito</SubmitButton>
              </ActionForm>
            </CardContent>
          </Card>
        </div>
      ) : null}
    </>
  );
}

function GoalCard({ goal, canManage }: { goal: Goal; canManage: boolean }) {
  const progress = goal.progress;
  const [stateLabel, stateVariant] = progress ? STATE_LABELS[progress.state] : ['', 'secondary'];
  return (
    <Card>
      <CardContent className="flex flex-col gap-3 p-5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-medium">{goal.title}</span>
          {progress ? (
            <Badge variant={stateVariant as 'success' | 'teal' | 'warning'}>{stateLabel}</Badge>
          ) : (
            <Badge
              variant={goal.overdue ? 'warning' : goal.status === 'done' ? 'success' : 'secondary'}
            >
              {goal.overdue ? 'Vencido' : MILESTONE_STATUS_LABELS[goal.status!]}
            </Badge>
          )}
          {goal.metric ? (
            <span className="text-xs text-muted-foreground">
              {GOAL_METRIC_LABELS[goal.metric]} · {GOAL_PERIOD_LABELS[goal.period!].toLowerCase()}
            </span>
          ) : goal.dueOn ? (
            <span className="text-xs text-muted-foreground">
              Fecha límite: {formatDate(goal.dueOn)}
            </span>
          ) : null}
        </div>
        {goal.note ? <p className="text-sm text-muted-foreground">{goal.note}</p> : null}
        {progress ? (
          <div className="flex flex-col gap-1">
            <div
              className="h-2 w-full overflow-hidden rounded-full bg-muted"
              role="progressbar"
              aria-valuenow={Math.min(100, progress.percent)}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label={`Avance de ${goal.title}`}
            >
              <div
                className={`h-full ${progress.state === 'behind' ? 'bg-warning' : 'bg-success'}`}
                style={{ width: `${Math.min(100, Math.max(0, progress.percent))}%` }}
              />
            </div>
            <p className="text-sm tabular-nums">
              {figure(goal, progress.current)} de {figure(goal, goal.target!)} ({progress.percent}{' '}
              %) · va el {progress.elapsedPercent} % del período
              {progress.state !== 'reached' && progress.projected !== progress.current
                ? ` · a este paso llegará a ${figure(goal, progress.projected)}`
                : ''}
            </p>
          </div>
        ) : null}
        {canManage ? (
          <div className="flex flex-wrap items-end gap-3">
            {progress ? (
              <ActionForm action={changeGoalTarget} hidden={{ goalId: goal.id }}>
                <div className="flex items-end gap-2">
                  <Field label="Cambiar la meta" htmlFor={`target-${goal.id}`}>
                    <Input
                      id={`target-${goal.id}`}
                      name="target"
                      inputMode="decimal"
                      defaultValue={goal.target ?? ''}
                      className="w-32"
                    />
                  </Field>
                  <SubmitButton size="sm" variant="outline">
                    Guardar
                  </SubmitButton>
                </div>
              </ActionForm>
            ) : (
              <ActionForm action={changeMilestoneStatus} hidden={{ goalId: goal.id }}>
                <div className="flex items-end gap-2">
                  <Field label="Estado" htmlFor={`status-${goal.id}`}>
                    <Select
                      id={`status-${goal.id}`}
                      name="status"
                      defaultValue={goal.status ?? 'pending'}
                    >
                      {MILESTONE_STATUSES.map((status) => (
                        <option key={status} value={status}>
                          {MILESTONE_STATUS_LABELS[status]}
                        </option>
                      ))}
                    </Select>
                  </Field>
                  <SubmitButton size="sm" variant="outline">
                    Guardar
                  </SubmitButton>
                </div>
              </ActionForm>
            )}
            <ActionForm action={removeGoal} hidden={{ goalId: goal.id }}>
              <SubmitButton
                confirm="La meta se borra y deja de medirse. Las métricas no cambian."
                confirmTitle="¿Borrar la meta?"
                confirmLabel="Sí, borrar"
                size="sm"
                variant="ghost"
              >
                Borrar
              </SubmitButton>
            </ActionForm>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
