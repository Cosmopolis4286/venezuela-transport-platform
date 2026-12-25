import {
  formatPaymentAmount,
  type OrganizationMembershipSummary,
  type OrganizationSettlement,
  type PartnerEarnings,
  type Payout,
  type SettlementEntry,
  type SettlementMonthSummary,
} from '@vtp/shared-types';
import Link from 'next/link';
import { Suspense } from 'react';
import { PageTitle } from '@/components/layout/page-header';
import { cursorFromQuery } from '@/lib/period';
import {
  PartnerSplit,
  PayoutLine,
  DriverBalances,
  SettlementBalances,
  SettlementEntries,
} from '@/components/portal/settlement-summary';
import { Button } from '@/components/ui/button';
import { Card, CardDescription, CardTitle, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { monthLabel, monthParam, shiftMonth } from '@/lib/month';
import { entriesPageParam, entriesPageQuery, splitEntriesPage } from '@/lib/settlement';
import { todayInVenezuela } from '@vtp/shared-types';
import { apiFetch } from '@/lib/server/api';
import { requireOrganizationPermission } from '@/lib/server/organization-access';
import { LoadingBlock } from '@/components/ui/loading-block';

export default function SettlementPage({
  params,
  searchParams,
}: PageProps<'/portal/organizations/[organizationId]/settlement'>) {
  return (
    <Suspense fallback={<LoadingBlock />}>
      <Settlement params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Settlement({
  params,
  searchParams,
}: {
  params: Promise<{ organizationId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { organizationId } = await params;
  await requireOrganizationPermission(organizationId, 'finance.view');
  const query = await searchParams;
  const month = monthParam(query.month);
  const payoutsBefore = cursorFromQuery(query.payoutsBefore);
  const entriesPage = entriesPageParam(query.entriesPage);
  const base = `/organizations/${encodeURIComponent(organizationId)}`;
  const [{ organization }, settlement, entriesRaw, summary, partners, payouts] = await Promise.all([
    apiFetch<OrganizationMembershipSummary>(base),
    apiFetch<OrganizationSettlement>(`${base}/settlement`),
    apiFetch<SettlementEntry[]>(
      `${base}/settlement/entries?month=${month}&${entriesPageQuery(entriesPage)}`,
    ),
    apiFetch<SettlementMonthSummary[]>(`${base}/settlement/entries/summary?month=${month}`),
    apiFetch<PartnerEarnings[]>(`${base}/settlement/partners?month=${month}`),
    apiFetch<Payout[]>(
      `${base}/payouts${payoutsBefore ? `?before=${encodeURIComponent(payoutsBefore)}` : ''}`,
    ),
  ]);

  const { rows: entries, hasMore } = splitEntriesPage(entriesRaw);
  const current = todayInVenezuela().slice(0, 7);
  const monthHref = (value: string) => `?month=${value}`;
  const entriesHref = (value: number) => `?month=${month}&entriesPage=${value}`;

  return (
    <>
      <div className="flex flex-col gap-2">
        <Link
          href={`/portal/organizations/${organization.id}`}
          className="text-sm text-muted-foreground hover:underline"
        >
          ← {organization.tradeName ?? organization.legalName}
        </Link>
        <PageTitle>Liquidaciones</PageTitle>
        <p className="text-sm text-muted-foreground">
          Por cada reserva pagada, la empresa gana su tarifa completa, en la moneda de la tarifa; el
          pasajero paga además el cargo por servicio de la plataforma. Si cobra la plataforma, le
          transfiere ese saldo; si cobra la empresa, la empresa le paga el cargo por servicio.
        </p>
      </div>

      <Card>
        <CardContent className="flex flex-col gap-4 p-6">
          <CardTitle>Saldo</CardTitle>
          <SettlementBalances
            settlement={settlement}
            onDemand={['taxi_line', 'moto_line'].includes(organization.type)}
          />
        </CardContent>
      </Card>

      <Card>
        <CardContent className="flex flex-col gap-4 p-6">
          <div className="flex flex-col gap-1">
            <CardTitle>Conductores</CardTitle>
            <CardDescription>
              Lo que ganaron tus conductores en las rutas que les pagan a ellos. La plataforma les
              paga directamente a la cuenta que indican en la app de transportistas.
            </CardDescription>
          </div>
          <DriverBalances drivers={settlement.drivers} />
        </CardContent>
      </Card>

      <Card>
        <CardContent className="flex flex-col gap-4 p-6">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div className="flex flex-col gap-1">
              <CardTitle>Reservas pagadas</CardTitle>
              <CardDescription>Por la fecha en que se confirmó el pago.</CardDescription>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <nav aria-label="Mes" className="flex items-center gap-1">
                <Link
                  href={monthHref(shiftMonth(month, -1))}
                  aria-label="Mes anterior"
                  className="rounded-md border px-3 py-1.5 text-sm hover:bg-muted"
                >
                  ‹
                </Link>
                <span className="min-w-36 px-2 text-center text-sm font-medium first-letter:uppercase">
                  {monthLabel(month)}
                </span>
                <Link
                  href={monthHref(shiftMonth(month, 1))}
                  aria-label="Mes siguiente"
                  aria-disabled={month >= current}
                  className={
                    'rounded-md border px-3 py-1.5 text-sm hover:bg-muted ' +
                    (month >= current ? 'pointer-events-none opacity-40' : '')
                  }
                >
                  ›
                </Link>
                {month !== current ? (
                  <Link
                    href={monthHref(current)}
                    className="ml-1 rounded-md border px-3 py-1.5 text-sm hover:bg-muted"
                  >
                    Este mes
                  </Link>
                ) : null}
              </nav>
              <form className="flex gap-2">
                <Input type="month" name="month" defaultValue={month} aria-label="Otro mes" />
                <Button type="submit" variant="outline">
                  Ver
                </Button>
              </form>
            </div>
          </div>
          {summary.map((row) => (
            <dl
              key={row.currency}
              aria-label={`Resumen de ${monthLabel(month)} en ${row.currency}`}
              className="grid gap-4 rounded-lg border bg-muted/30 p-4 sm:grid-cols-4"
            >
              <div>
                <dt className="text-sm text-muted-foreground">Ganado por la empresa</dt>
                <dd className="text-xl font-semibold tabular-nums">
                  {formatPaymentAmount(row.earned, row.currency)}
                </dd>
              </div>
              <div>
                <dt className="text-sm text-muted-foreground">Reservas pagadas</dt>
                <dd className="text-xl font-semibold tabular-nums">{row.sales}</dd>
              </div>
              <div>
                <dt className="text-sm text-muted-foreground">Pagado por pasajeros</dt>
                <dd className="text-xl font-semibold tabular-nums">
                  {formatPaymentAmount(row.gross, row.currency)}
                </dd>
              </div>
              <div>
                <dt className="text-sm text-muted-foreground">Cargo por servicio</dt>
                <dd className="text-xl font-semibold tabular-nums">
                  {formatPaymentAmount(row.commission, row.currency)}
                </dd>
              </div>
            </dl>
          ))}
          <SettlementEntries
            entries={entries}
            page={entriesPage}
            newerHref={entriesPage > 1 ? entriesHref(entriesPage - 1) : undefined}
            olderHref={hasMore ? entriesHref(entriesPage + 1) : undefined}
          />
        </CardContent>
      </Card>

      {partners.some((p) => p.partnerName) ? (
        <Card>
          <CardContent className="flex flex-col gap-4 p-6">
            <div className="flex flex-col gap-1">
              <CardTitle>Reparto por socio</CardTitle>
              <CardDescription>
                Lo que ganó cada dueño de unidad en el mes, según la unidad que hizo cada viaje. Se
                anota el socio en la ficha de cada vehículo.
              </CardDescription>
            </div>
            <PartnerSplit partners={partners} />
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardContent className="flex flex-col gap-4 p-6">
          <CardTitle>Pagos recibidos de la plataforma</CardTitle>
          {payouts.length === 0 ? (
            <p className="text-sm text-muted-foreground">Todavía no hay pagos.</p>
          ) : (
            <ul className="flex flex-col divide-y">
              {payouts.map((payout) => (
                <PayoutLine key={payout.id} payout={payout} />
              ))}
            </ul>
          )}
          {payouts.length >= 100 ? (
            <Link
              className="text-sm underline"
              href={`?${new URLSearchParams({ month, payoutsBefore: payouts.at(-1)!.createdAt })}`}
            >
              Ver pagos anteriores
            </Link>
          ) : null}
        </CardContent>
      </Card>
    </>
  );
}
