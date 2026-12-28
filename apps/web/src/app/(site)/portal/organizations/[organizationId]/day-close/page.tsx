import {
  formatPaymentAmount,
  isCalendarDate,
  longDate,
  networkClock,
  todayInVenezuela,
  type CashAmount,
  type DayClose,
  type DayCloseUnit,
} from '@vtp/shared-types';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import Link from 'next/link';
import { Suspense } from 'react';
import { PageTitle } from '@/components/layout/page-header';
import { PortalStat, PortalStats } from '@/components/layout/portal-stat';
import { PrintButton } from '@/components/portal/print-button';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardTitle } from '@/components/ui/card';
import { LoadingBlock } from '@/components/ui/loading-block';
import { apiFetch } from '@/lib/server/api';
import { ActionForm, SubmitButton } from '@/components/portal/action-form';
import { settleBalance, undoSettlement } from '../vehicles/actions';
import { describeRule } from '../vehicles/vehicle-split';
import { requireOrganizationPermission } from '@/lib/server/organization-access';
import { shiftDate } from '@/lib/trips';

export default function DayClosePage({
  params,
  searchParams,
}: PageProps<'/portal/organizations/[organizationId]/day-close'>) {
  return (
    <Suspense fallback={<LoadingBlock />}>
      <DayCloseView params={params} searchParams={searchParams} />
    </Suspense>
  );
}

const amounts = (rows: CashAmount[]) =>
  rows.length ? rows.map((r) => formatPaymentAmount(r.amount, r.currency)).join(' · ') : '—';

/** One line of the statement: a label and its amounts. */
function Line({
  label,
  rows,
  strong,
  note,
}: {
  label: string;
  rows: CashAmount[];
  strong?: boolean;
  note?: string;
}) {
  return (
    <div className={'flex flex-wrap justify-between gap-x-4 ' + (strong ? 'font-semibold' : '')}>
      <dt>
        {label}
        {note ? (
          <span className="ml-2 text-xs font-normal text-muted-foreground">{note}</span>
        ) : null}
      </dt>
      <dd className="tabular-nums">{amounts(rows)}</dd>
    </div>
  );
}

async function DayCloseView({
  params,
  searchParams,
}: {
  params: Promise<{ organizationId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { organizationId } = await params;
  const { date: rawDate } = await searchParams;
  const { organization, permissions } = await requireOrganizationPermission(
    organizationId,
    'finance.view',
  );
  const today = todayInVenezuela();
  const date = isCalendarDate(rawDate) ? rawDate : today;
  const base = `/portal/organizations/${organization.id}`;
  const report = await apiFetch<DayClose>(
    `/organizations/${encodeURIComponent(organization.id)}/reports/day-close?date=${date}`,
  );
  const href = (next: string) => `${base}/day-close?date=${next}`;
  const toReview = report.units.reduce((n, u) => n + u.toReview, 0);

  return (
    <>
      <div className="flex flex-col gap-2 print:hidden">
        <Link href={`${base}/reports`} className="text-sm text-muted-foreground hover:underline">
          ← Reportes
        </Link>
        <PageTitle>Cierre del día por carro</PageTitle>
        <p className="text-sm text-muted-foreground">
          Lo que vendió, cobró y gastó cada vehículo en el día, en un solo lugar. Las monedas no se
          convierten. El efectivo de un viaje ya cerrado cuenta como lo declaró el conductor; el de
          uno sin cerrar, como lo espera el sistema.
        </p>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold first-letter:uppercase">
          {longDate(date)}
          {date === today ? (
            <Badge variant="default" className="ml-2 align-middle">
              Hoy
            </Badge>
          ) : null}
        </h2>
        <div className="flex flex-wrap items-center gap-2 print:hidden">
          <nav aria-label="Cambiar de día" className="flex items-center gap-1">
            <Button asChild variant="outline" size="icon" aria-label="Día anterior">
              <Link href={href(shiftDate(date, -1))}>
                <ChevronLeft aria-hidden className="h-4 w-4" />
              </Link>
            </Button>
            <Button asChild variant={date === today ? 'default' : 'outline'}>
              <Link href={href(today)}>Hoy</Link>
            </Button>
            <Button asChild variant="outline" size="icon" aria-label="Día siguiente">
              <Link href={href(shiftDate(date, 1))}>
                <ChevronRight aria-hidden className="h-4 w-4" />
              </Link>
            </Button>
          </nav>
          <PrintButton label="Imprimir" />
        </div>
      </div>

      {report.unassignedCash.length > 0 ? (
        <p
          role="status"
          className="rounded-lg border border-warning/50 bg-warning/10 px-4 py-3 text-sm"
        >
          <strong>Hay ventas en efectivo sin viaje:</strong> {amounts(report.unassignedCash)}. No
          están en ningún cierre; el conductor debe revisarlas.
        </p>
      ) : null}
      {toReview > 0 ? (
        <p
          role="status"
          className="rounded-lg border border-warning/50 bg-warning/10 px-4 py-3 text-sm"
        >
          <strong>{toReview === 1 ? '1 cierre' : `${toReview} cierres`} con diferencias</strong> por
          revisar.{' '}
          <Link href={`${base}/closures`} className="font-medium underline">
            Ir a Cierres de caja
          </Link>
        </p>
      ) : null}

      {report.units.length === 0 ? (
        <Card>
          <CardContent className="p-6 text-sm text-muted-foreground">
            No hubo salidas ni gastos de vehículos este día.
          </CardContent>
        </Card>
      ) : (
        <>
          <PortalStats>
            <PortalStat label="Vehículos" value={report.units.length} />
            <PortalStat
              label="Viajes cerrados"
              value={`${report.units.reduce((n, u) => n + u.closedTrips, 0)} de ${report.units.reduce((n, u) => n + u.trips.length, 0)}`}
            />
          </PortalStats>
          {report.units.map((unit) => (
            <UnitCard
              key={unit.vehicleId ?? 'none'}
              unit={unit}
              base={base}
              organizationId={organization.id}
              date={date}
              canManage={permissions.includes('finance.manage')}
            />
          ))}
        </>
      )}
    </>
  );
}

function UnitCard({
  unit,
  base,
  organizationId,
  date,
  canManage,
}: {
  unit: DayCloseUnit;
  base: string;
  organizationId: string;
  date: string;
  canManage: boolean;
}) {
  const title = unit.vehicleId
    ? `${unit.plate ?? '—'}${unit.label ? ` · ${unit.label}` : ''}`
    : 'Salidas sin vehículo asignado';
  const loss = unit.net.some((n) => Number(n.amount) < 0);
  return (
    <Card className={loss ? 'border-destructive/50' : undefined}>
      <CardContent className="flex flex-col gap-4 p-6 print:break-inside-avoid">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-col gap-1">
            <CardTitle>{title}</CardTitle>
            <CardDescription>
              {unit.trips.length === 0
                ? 'Sin salidas este día.'
                : `${unit.closedTrips} de ${unit.trips.length} viajes con cierre de caja`}
            </CardDescription>
          </div>
          {unit.toReview > 0 ? <Badge variant="warning">Cierre por revisar</Badge> : null}
          {loss ? <Badge variant="destructive">Pérdida</Badge> : null}
        </div>
        {unit.trips.length > 0 ? (
          <ul className="flex flex-col gap-1 text-sm">
            {unit.trips.map((t) => (
              <li key={t.tripId} className="flex flex-wrap gap-x-3">
                <span className="font-medium tabular-nums">{networkClock(t.departsAt)}</span>
                <span>{t.route}</span>
                <span className="text-muted-foreground">{t.driver ?? 'Sin conductor'}</span>
                <span className="text-xs text-muted-foreground">
                  {t.closure
                    ? t.closure.status === 'balanced'
                      ? 'Caja cuadrada'
                      : t.closure.status === 'reviewed'
                        ? 'Caja revisada'
                        : `Caja con ${t.closure.discrepancies} diferencia(s)`
                    : t.arrived
                      ? 'Falta el cierre de caja'
                      : 'En camino o por salir'}
                </span>
              </li>
            ))}
          </ul>
        ) : null}
        <dl className="flex flex-col gap-1 border-t pt-3 text-sm">
          <Line label="Boletos de la app" rows={unit.appSales} note="sin la comisión" />
          <Line
            label="Efectivo"
            rows={unit.cashCounted}
            note={
              amounts(unit.cashCounted) !== amounts(unit.cashExpected)
                ? `el sistema esperaba ${amounts(unit.cashExpected)}`
                : undefined
            }
          />
          <Line label="Encomiendas cobradas" rows={unit.parcelsCollected} />
          <Line label="Ingresos" rows={unit.income} strong />
          <Line label="Gastos de la empresa" rows={unit.companyCosts} />
          <Line label="Gastos compartidos por el conductor" rows={unit.sharedCosts} />
          <Line label="Neto del día" rows={unit.net} strong />
          {unit.advances.length ? (
            <Line label="Vales al conductor" rows={unit.advances} note="no restan del neto" />
          ) : null}
          {unit.split ? (
            <>
              <Line label="Para el dueño" rows={unit.split.owner} strong />
              <Line
                label="Para el conductor"
                rows={unit.split.driver}
                strong
                note={
                  unit.split.driver.some((r) => Number(r.amount) < 0)
                    ? 'debe la diferencia'
                    : undefined
                }
              />
              {unit.advances.length ? (
                <Line
                  label="Le queda al conductor tras los vales"
                  rows={unit.split.driverBalance}
                  strong
                  note={
                    unit.split.driverBalance.some((r) => Number(r.amount) < 0)
                      ? 'debe la diferencia'
                      : undefined
                  }
                />
              ) : null}
              {unit.split.carried.length ? (
                <Line
                  label="Saldo que trae de días anteriores"
                  rows={unit.split.carried}
                  note={
                    unit.split.carried.some((r) => Number(r.amount) < 0) ? 'debe' : 'a su favor'
                  }
                />
              ) : null}
              {unit.split.carried.length || unit.split.accumulated.length ? (
                <Line
                  label="Saldo del conductor al cierre"
                  rows={unit.split.accumulated}
                  strong
                  note={
                    unit.split.accumulated.some((r) => Number(r.amount) < 0)
                      ? 'debe la diferencia'
                      : undefined
                  }
                />
              ) : null}
              <p className="pt-1 text-xs text-muted-foreground">{describeRule(unit.split.rule)}.</p>
              {unit.split.settledThrough ? (
                <p className="text-xs text-muted-foreground">
                  Cuentas saldadas hasta el {unit.split.settledThrough}.
                </p>
              ) : null}
              {canManage && unit.vehicleId ? (
                <div className="flex flex-wrap gap-2 pt-2 print:hidden">
                  <ActionForm
                    action={settleBalance}
                    hidden={{ organizationId, vehicleId: unit.vehicleId, throughDay: date }}
                  >
                    <SubmitButton
                      confirm="El saldo del conductor hasta este día deja de arrastrarse a los días siguientes."
                      confirmTitle="¿Saldar las cuentas?"
                      confirmLabel="Sí, saldar"
                      size="sm"
                      variant="outline"
                    >
                      Saldar cuentas hasta este día
                    </SubmitButton>
                  </ActionForm>
                  {unit.split.settlementId ? (
                    <ActionForm
                      action={undoSettlement}
                      hidden={{
                        organizationId,
                        vehicleId: unit.vehicleId,
                        settlementId: unit.split.settlementId,
                      }}
                    >
                      <SubmitButton
                        confirm="El saldo vuelve a arrastrarse desde los días anteriores."
                        confirmTitle="¿Reabrir el saldo?"
                        confirmLabel="Sí, reabrir"
                        size="sm"
                        variant="ghost"
                      >
                        Deshacer el saldo
                      </SubmitButton>
                    </ActionForm>
                  ) : null}
                </div>
              ) : null}
            </>
          ) : unit.vehicleId ? (
            <p className="pt-2 text-xs text-muted-foreground print:hidden">
              Sin regla de reparto.{' '}
              <Link
                href={`${base}/vehicles/${unit.vehicleId}`}
                className="font-medium text-primary underline"
              >
                Definirla en la ficha del vehículo
              </Link>
            </p>
          ) : null}
          {unit.parcelsPending.length > 0 ? (
            <p className="pt-2 text-xs text-muted-foreground">
              Encomiendas por cobrar (no cuentan todavía): {amounts(unit.parcelsPending)}.
            </p>
          ) : null}
        </dl>
      </CardContent>
    </Card>
  );
}
