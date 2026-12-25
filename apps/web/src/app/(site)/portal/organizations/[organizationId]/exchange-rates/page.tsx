import { type BcvRate, type BrlRate, type ExchangeRate } from '@vtp/shared-types';
import { Suspense } from 'react';
import { PageTitle } from '@/components/layout/page-header';
import { OfficialRate } from '@/components/portal/official-rate';
import { RateHistoryPanel } from '@/components/portal/rate-history';
import { Card, CardContent, CardDescription, CardTitle } from '@/components/ui/card';
import { LoadingBlock } from '@/components/ui/loading-block';
import { formatDate } from '@/lib/labels';
import { apiFetch } from '@/lib/server/api';
import { requireOrganizationPermission } from '@/lib/server/organization-access';
import { convertUsd, effectiveBrl } from '@/lib/rates';

export default function ExchangeRatesPage({
  params,
}: PageProps<'/portal/organizations/[organizationId]/exchange-rates'>) {
  return (
    <Suspense fallback={<LoadingBlock />}>
      <Content params={params} />
    </Suspense>
  );
}

async function Content({ params }: { params: Promise<{ organizationId: string }> }) {
  const { organizationId } = await params;
  const { organization } = await requireOrganizationPermission(organizationId);
  return (
    <>
      <PageTitle>Tasas de cambio</PageTitle>
      <ExchangeRates organizationId={organization.id} />
      <RateHistoryPanel />
    </>
  );
}

/** The rates the platform converts this operator's fares with when passengers pay. */
async function ExchangeRates({ organizationId }: { organizationId: string }) {
  const [rates, { rate: bcv }, { rate: officialBrl }] = await Promise.all([
    apiFetch<ExchangeRate[]>(`/organizations/${organizationId}/exchange-rates`),
    apiFetch<{ rate: BcvRate | null }>('/exchange-rates/official', { auth: false }),
    apiFetch<{ rate: BrlRate | null }>('/exchange-rates/official-brl', { auth: false }),
  ]);
  // What a passenger would be charged for a US$ 10 fare today, with the rates really in use.
  const manualBrl = rates.find((r) => r.currency === 'BRL');
  const brl = effectiveBrl(officialBrl?.unitsPerUsd, manualBrl?.unitsPerUsd);
  const inBs = bcv ? convertUsd(10, bcv.unitsPerUsd) : null;
  const inBrl = brl ? convertUsd(10, brl.unitsPerUsd) : null;
  return (
    <Card>
      <CardContent className="flex flex-col gap-4 p-6">
        <div className="flex flex-col gap-1">
          <CardTitle>Tasas de cambio</CardTitle>
          <CardDescription>
            Con ellas se convierten tus precios al cobrar. Los bolívares usan siempre la tasa
            oficial del BCV y los reales (PIX) la oficial del Banco Central do Brasil; USDT se cobra
            1:1 con el dólar. Las tasas las administra VTP y se actualizan solas; sin una tasa
            reciente, esa moneda no se ofrece. El monto se fija cuando el pasajero elige cómo pagar.
          </CardDescription>
        </div>
        <OfficialRate />
        <div className="rounded-md border p-3 text-sm">
          <p className="font-medium">Ejemplo: un pasaje de US$ 10,00 se cobra hoy así</p>
          <ul className="mt-1 flex flex-col gap-0.5">
            <li>
              Pago móvil o transferencia:{' '}
              {inBs ? (
                `Bs. ${Number(inBs).toLocaleString('es-VE', { minimumFractionDigits: 2 })}`
              ) : (
                <span className="text-destructive">
                  no se ofrece (no hay tasa del BCV reciente)
                </span>
              )}
            </li>
            <li>
              PIX:{' '}
              {inBrl ? (
                `R$ ${Number(inBrl).toLocaleString('es-VE', { minimumFractionDigits: 2 })}${brl?.source === 'manual' ? ' (con la tasa que escribiste)' : ''}`
              ) : (
                <span className="text-muted-foreground">no se ofrece (no hay tasa en reales)</span>
              )}
            </li>
            <li>USDT: US$ 10,00 (1 a 1 con el dólar)</li>
          </ul>
        </div>
        <div className="flex flex-col gap-1 text-sm">
          <p className="font-medium">Tasa de respaldo en reales (PIX)</p>
          <p className="text-muted-foreground">
            {manualBrl ? (
              <>
                {String(Number(manualBrl.unitsPerUsd))} R$ por dólar, fijada por la administración
                de VTP el {formatDate(manualBrl.updatedAt)}. Solo se usa cuando no hay una tasa
                oficial reciente.
              </>
            ) : (
              'Sin tasa de respaldo. Las tasas las fija la administración de VTP; tu empresa no necesita escribirlas.'
            )}
          </p>
        </div>
      </CardContent>
    </Card>
  );
}
