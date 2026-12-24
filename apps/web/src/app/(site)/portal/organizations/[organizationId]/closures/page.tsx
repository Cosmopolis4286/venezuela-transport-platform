import {
  formatPaymentAmount,
  todayInVenezuela,
  TRIP_CLOSURE_DISCREPANCY_LABELS,
  type CashAmount,
  type TripClosure,
  type TripClosureStatus,
} from '@vtp/shared-types';
import { CircleCheck, ClipboardCheck, TrendingDown, TrendingUp } from 'lucide-react';
import Link from 'next/link';
import { Suspense } from 'react';
import { PageTitle } from '@/components/layout/page-header';
import { PortalStat, PortalStats } from '@/components/layout/portal-stat';
import { ActionForm, SubmitButton } from '@/components/portal/action-form';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Select, Textarea } from '@/components/ui/input';
import {
  CLOSURE_PERIODS,
  DEFAULT_PERIOD,
  balancedShare,
  closingDrivers,
  discrepancyTotal,
  sinceDate,
  sortClosures,
  unboardedTotal,
  type ClosurePeriod,
} from '@/lib/closures';
import { formatDate } from '@/lib/labels';
import { apiFetch } from '@/lib/server/api';
import { requireOrganizationPermission } from '@/lib/server/organization-access';
import { shiftDate } from '@/lib/trips';
import { reviewClosure } from './actions';
import { LoadingBlock } from '@/components/ui/loading-block';

export default function ClosuresPage({
  params,
  searchParams,
}: PageProps<'/portal/organizations/[organizationId]/closures'>) {
  return (
    <Suspense fallback={<LoadingBlock />}>
      <Closures params={params} searchParams={searchParams} />
    </Suspense>
  );
}

const money = (items: CashAmount[]) =>
  items.length ? items.map((i) => formatPaymentAmount(i.amount, i.currency)).join(' · ') : '—';

/** A total with two currencies does not fit one figure: the first is the figure, the rest the note. */
const moneyStat = (items: CashAmount[], fallback: string) => ({
  value: items.length ? formatPaymentAmount(items[0].amount, items[0].currency) : '—',
  note: items.length > 1 ? `y ${money(items.slice(1))}` : fallback,
});

const TABS: { value: TripClosureStatus; label: string }[] = [
  { value: 'review', label: 'Por revisar' },
  { value: 'reviewed', label: 'Revisados' },
  { value: 'balanced', label: 'Cuadran' },
];

async function Closures({
  params,
  searchParams,
}: {
  params: Promise<{ organizationId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { organizationId } = await params;
  const { organization, permissions } = await requireOrganizationPermission(
    organizationId,
    'reports.view',
  );
  const { status: rawStatus, days: rawDays, driver: rawDriver } = await searchParams;
  const status = TABS.find((t) => t.value === rawStatus)?.value ?? 'review';
  const period: ClosurePeriod =
    CLOSURE_PERIODS.find((d) => String(d) === rawDays) ?? DEFAULT_PERIOD;
  const driver = typeof rawDriver === 'string' ? rawDriver : '';
  const closures = await apiFetch<TripClosure[]>(
    `/organizations/${encodeURIComponent(organizationId)}/trip-closures`,
  );
  const canReview = permissions.includes('finance.manage');
  const since = shiftDate(todayInVenezuela(), -period);

  // What waits for review is never hidden by the period: it must be cleared whatever its age.
  const pending = closures.filter((c) => c.status === 'review');
  const recent = sinceDate(closures, since);
  const counts: Record<TripClosureStatus, number> = {
    review: pending.length,
    reviewed: recent.filter((c) => c.status === 'reviewed').length,
    balanced: recent.filter((c) => c.status === 'balanced').length,
  };
  const pool = status === 'review' ? pending : recent.filter((c) => c.status === status);
  const rows = sortClosures(
    pool.filter((c) => !driver || c.closedBy === driver),
    status === 'review',
  );
  const drivers = closingDrivers(pool);
  const share = balancedShare(recent);
  const short = discrepancyTotal(pending, 'cash_short');
  const over = discrepancyTotal(pending, 'cash_over');
  const unboarded = unboardedTotal(pending);
  const pageHref = `/portal/organizations/${organization.id}/closures`;
  const hrefFor = (next: { status?: string; days?: number; driver?: string }) => {
    const query = new URLSearchParams();
    const nextStatus = next.status ?? status;
    if (nextStatus !== 'review') query.set('status', nextStatus);
    const nextDays = next.days ?? period;
    if (nextDays !== DEFAULT_PERIOD) query.set('days', String(nextDays));
    const nextDriver = next.driver === undefined ? driver : next.driver;
    if (nextDriver) query.set('driver', nextDriver);
    const text = query.toString();
    return text ? `${pageHref}?${text}` : pageHref;
  };

  return (
    <>
      <div className="flex flex-col gap-2">
        <Link
          href={`/portal/organizations/${organization.id}`}
          className="text-sm text-muted-foreground hover:underline"
        >
          ← {organization.tradeName ?? organization.legalName}
        </Link>
        <PageTitle>Cierres de caja</PageTitle>
        <p className="text-sm text-muted-foreground">
          Al terminar cada viaje el conductor declara el efectivo que tiene. Aquí ves lo que no
          cuadra con las reservas de pago a bordo, las ventas en efectivo y los abordajes.
        </p>
      </div>
      <PortalStats>
        <PortalStat
          icon={ClipboardCheck}
          tint="amber"
          label="Por revisar"
          value={pending.length}
          note={
            unboarded > 0
              ? `${unboarded} ${unboarded === 1 ? 'reserva' : 'reservas'} sin abordar`
              : undefined
          }
          tone={pending.length > 0 ? 'warning' : undefined}
        />
        <PortalStat
          icon={TrendingDown}
          tint="amber"
          label="Falta efectivo"
          value={moneyStat(short, 'en lo que está por revisar').value}
          note={moneyStat(short, 'en lo que está por revisar').note}
        />
        <PortalStat
          icon={TrendingUp}
          tint="blue"
          label="Sobra efectivo"
          value={moneyStat(over, 'en lo que está por revisar').value}
          note={moneyStat(over, 'en lo que está por revisar').note}
        />
        <PortalStat
          icon={CircleCheck}
          tint="green"
          label={`Cuadran (${period} días)`}
          value={share === null ? '—' : `${share}%`}
          note={`de ${recent.length} ${recent.length === 1 ? 'cierre' : 'cierres'}`}
        />
      </PortalStats>
      <Card>
        <CardContent className="flex flex-col gap-4 p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2" role="tablist" aria-label="Estado">
              {TABS.map((tab) => (
                <Link
                  key={tab.value}
                  role="tab"
                  aria-selected={status === tab.value}
                  href={hrefFor({ status: tab.value, driver: '' })}
                  className={
                    'rounded-full border px-4 py-1.5 text-sm hover:bg-muted ' +
                    (status === tab.value ? 'border-primary bg-primary/10 font-medium' : '')
                  }
                >
                  {tab.label} <span className="tabular-nums">({counts[tab.value]})</span>
                </Link>
              ))}
            </div>
            {status !== 'review' ? (
              <nav aria-label="Período" className="flex flex-wrap items-center gap-2">
                {CLOSURE_PERIODS.map((days) => (
                  <Link
                    key={days}
                    href={hrefFor({ days })}
                    aria-current={period === days ? 'true' : undefined}
                    className={
                      'rounded-full border px-3 py-1 text-sm hover:bg-muted ' +
                      (period === days ? 'border-primary bg-primary/10 font-medium' : '')
                    }
                  >
                    Últimos {days} días
                  </Link>
                ))}
              </nav>
            ) : null}
          </div>
          {drivers.length > 1 ? (
            <form className="flex flex-wrap items-center gap-2">
              {status !== 'review' ? <input type="hidden" name="status" value={status} /> : null}
              {period !== DEFAULT_PERIOD ? (
                <input type="hidden" name="days" value={period} />
              ) : null}
              <Select name="driver" defaultValue={driver} aria-label="Conductor" className="w-auto">
                <option value="">Todos los conductores</option>
                {drivers.map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </Select>
              <Button type="submit" variant="outline" size="sm">
                Filtrar
              </Button>
              {driver ? (
                <Button asChild variant="ghost" size="sm">
                  <Link href={hrefFor({ driver: '' })}>Quitar filtro</Link>
                </Button>
              ) : null}
            </form>
          ) : null}
          {rows.length === 0 ? (
            <div className="flex flex-col gap-2 rounded-lg border border-dashed p-6 text-sm text-muted-foreground">
              <p>
                {driver
                  ? 'Ese conductor no tiene cierres aquí.'
                  : status === 'review'
                    ? 'No hay cierres con diferencias por revisar. ¡Todo al día!'
                    : status === 'reviewed'
                      ? `No hay cierres revisados en los últimos ${period} días.`
                      : `Todavía no hay cierres que cuadren en los últimos ${period} días.`}
              </p>
              {driver ? (
                <Link
                  href={hrefFor({ driver: '' })}
                  className="w-fit font-medium text-foreground underline"
                >
                  Ver todos los conductores
                </Link>
              ) : status !== 'balanced' && counts.balanced > 0 ? (
                <Link
                  href={hrefFor({ status: 'balanced' })}
                  className="w-fit font-medium text-foreground underline"
                >
                  Ver los que cuadran ({counts.balanced})
                </Link>
              ) : null}
            </div>
          ) : (
            <ul className="flex flex-col divide-y">
              {rows.map((closure) => (
                <ClosureRow
                  key={closure.id}
                  closure={closure}
                  organizationId={organization.id}
                  canReview={canReview}
                />
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </>
  );
}

function ClosureRow({
  closure,
  organizationId,
  canReview,
}: {
  closure: TripClosure;
  organizationId: string;
  canReview: boolean;
}) {
  return (
    <li className="flex flex-col gap-2 py-4">
      <div className="flex flex-wrap items-center gap-2">
        <Badge
          variant={
            closure.status === 'review'
              ? 'warning'
              : closure.status === 'reviewed'
                ? 'secondary'
                : 'success'
          }
        >
          {closure.status === 'review'
            ? 'Por revisar'
            : closure.status === 'reviewed'
              ? 'Revisado'
              : 'Cuadra'}
        </Badge>
        <span className="font-medium">{closure.route.name}</span>
        <span className="text-sm text-muted-foreground">
          {formatDate(`${closure.serviceDate}T12:00:00Z`)}
          {closure.closedBy ? ` · conductor ${closure.closedBy}` : ''}
        </span>
        <Link
          href={`/portal/organizations/${organizationId}/trips/${closure.tripId}`}
          className="text-sm font-medium underline"
        >
          Ver pasajeros
        </Link>
      </div>
      <dl className="grid max-w-xl grid-cols-3 gap-3 rounded-lg bg-muted/40 p-3 text-sm">
        <div>
          <dt className="text-xs text-muted-foreground">Esperado</dt>
          <dd className="font-medium tabular-nums">{money(closure.expectedCash)}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">Declarado</dt>
          <dd className="font-medium tabular-nums">{money(closure.declaredCash)}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">Abordaron</dt>
          <dd className="font-medium tabular-nums">
            {closure.manifest.boarded} de {closure.manifest.passengers}
            {closure.manifest.noShow > 0 ? (
              <span className="font-normal text-muted-foreground">
                {' '}
                ({closure.manifest.noShow} sin abordar)
              </span>
            ) : null}
          </dd>
        </div>
      </dl>
      {closure.discrepancies.length ? (
        <ul className="flex flex-wrap gap-2">
          {closure.discrepancies.map((d) => (
            <li key={`${d.kind}-${d.currency ?? ''}`}>
              <Badge variant="destructive">
                {TRIP_CLOSURE_DISCREPANCY_LABELS[d.kind]}
                {d.amount && d.currency ? `: ${formatPaymentAmount(d.amount, d.currency)}` : ''}
                {d.count ? `: ${d.count}` : ''}
              </Badge>
            </li>
          ))}
        </ul>
      ) : null}
      {closure.notes ? <p className="text-sm">«{closure.notes}»</p> : null}
      {closure.status === 'reviewed' ? (
        <p className="rounded-md border bg-muted/20 p-3 text-sm">
          <span className="font-medium">Revisión ({formatDate(closure.reviewedAt!)}):</span>{' '}
          {closure.reviewNotes}
        </p>
      ) : closure.status === 'review' && canReview ? (
        <ActionForm action={reviewClosure} hidden={{ organizationId, closureId: closure.id }}>
          <div className="flex flex-wrap items-end gap-2">
            <Textarea
              name="notes"
              required
              minLength={3}
              maxLength={500}
              rows={2}
              className="max-w-lg"
              placeholder="Qué pasó y cómo se resolvió"
              aria-label="Nota de la revisión"
            />
            <SubmitButton size="sm">Marcar revisado</SubmitButton>
          </div>
        </ActionForm>
      ) : closure.status === 'review' ? (
        <p className="text-sm text-muted-foreground">Solo finanzas puede marcarlo como revisado.</p>
      ) : null}
    </li>
  );
}
