import {
  type OrganizationMembershipSummary,
  type OrganizationSettlement,
  type PartnerEarnings,
  type Payout,
  type SettlementEntry,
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
import { monthParam } from '@/lib/month';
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
  const base = `/organizations/${encodeURIComponent(organizationId)}`;
  const [{ organization }, settlement, entries, partners, payouts] = await Promise.all([
    apiFetch<OrganizationMembershipSummary>(base),
    apiFetch<OrganizationSettlement>(`${base}/settlement`),
    apiFetch<SettlementEntry[]>(`${base}/settlement/entries?month=${month}`),
    apiFetch<PartnerEarnings[]>(`${base}/settlement/partners?month=${month}`),
    apiFetch<Payout[]>(
      `${base}/payouts${payoutsBefore ? `?before=${encodeURIComponent(payoutsBefore)}` : ''}`,
    ),
  ]);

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
            <form className="flex gap-2">
              <Input type="month" name="month" defaultValue={month} aria-label="Mes" />
              <Button type="submit" variant="outline">
                Ver
              </Button>
            </form>
          </div>
          <SettlementEntries entries={entries} />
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
