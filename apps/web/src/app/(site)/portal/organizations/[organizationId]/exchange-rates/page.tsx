import {
  MANUAL_RATE_CURRENCIES,
  type BcvRate,
  type BrlRate,
  type ExchangeRate,
  type RateCurrency,
} from '@vtp/shared-types';
import { Suspense } from 'react';
import { PageTitle } from '@/components/layout/page-header';
import { ActionForm, SubmitButton } from '@/components/portal/action-form';
import { Alert } from '@/components/ui/alert';
import { OfficialRate } from '@/components/portal/official-rate';
import { Card, CardContent, CardDescription, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Field } from '@/components/ui/label';
import { LoadingBlock } from '@/components/ui/loading-block';
import { formatDate } from '@/lib/labels';
import { apiFetch } from '@/lib/server/api';
import { requireOrganizationPermission } from '@/lib/server/organization-access';
import { convertUsd, effectiveBrl, isStaleManualRate } from '@/lib/rates';
import { saveExchangeRates } from './actions';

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
  const { organization, permissions } = await requireOrganizationPermission(organizationId);
  return (
    <>
      <PageTitle>Tasas de cambio</PageTitle>
      <ExchangeRates
        organizationId={organization.id}
        canManage={permissions.includes('routes.manage')}
      />
    </>
  );
}

const RATE_LABELS: Record<RateCurrency, string> = {
  VES: 'Bolívares (Bs.) por dólar — pago móvil y transferencia',
  BRL: 'Reales (R$) por dólar — PIX',
};

/** The rates the platform converts this operator's fares with when passengers pay. */
async function ExchangeRates({
  organizationId,
  canManage,
}: {
  organizationId: string;
  canManage: boolean;
}) {
  const [rates, { rate: bcv }, { rate: officialBrl }] = await Promise.all([
    apiFetch<ExchangeRate[]>(`/organizations/${organizationId}/exchange-rates`),
    apiFetch<{ rate: BcvRate | null }>('/exchange-rates/official', { auth: false }),
    apiFetch<{ rate: BrlRate | null }>('/exchange-rates/official-brl', { auth: false }),
  ]);
  const now = new Date().getTime();
  const rateFor = (currency: RateCurrency) => rates.find((r) => r.currency === currency);
  // What a passenger would be charged for a US$ 10 fare today, with the rates really in use.
  const manualBrl = rateFor('BRL');
  const brl = effectiveBrl(officialBrl?.unitsPerUsd, manualBrl?.unitsPerUsd);
  const inBs = bcv ? convertUsd(10, bcv.unitsPerUsd) : null;
  const inBrl = brl ? convertUsd(10, brl.unitsPerUsd) : null;
  const staleManual = manualBrl && isStaleManualRate(manualBrl.updatedAt, now);
  return (
    <Card>
      <CardContent className="flex flex-col gap-4 p-6">
        <div className="flex flex-col gap-1">
          <CardTitle>Tasas de cambio</CardTitle>
          <CardDescription>
            Con ellas se convierten tus precios al cobrar. Los bolívares usan siempre la tasa
            oficial del BCV y los reales (PIX) la oficial del Banco Central do Brasil; USDT se cobra
            1:1 con el dólar. La tasa en reales que escribas aquí solo se usa cuando no hay una
            oficial reciente; sin ninguna, PIX no se ofrece. El monto se fija cuando el pasajero
            elige cómo pagar.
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
        {staleManual ? (
          <Alert>
            La tasa en reales que escribiste es del {formatDate(manualBrl.updatedAt)}. Solo se usa
            si no hay una oficial reciente; revísala o bórrala.
          </Alert>
        ) : null}
        <ActionForm action={saveExchangeRates} hidden={{ organizationId }}>
          <div className="grid gap-3 sm:grid-cols-2">
            {MANUAL_RATE_CURRENCIES.map((currency) => {
              const rate = rateFor(currency);
              return canManage ? (
                <Field key={currency} label={RATE_LABELS[currency]} htmlFor={`rate-${currency}`}>
                  <Input
                    id={`rate-${currency}`}
                    name={`rate:${currency}`}
                    inputMode="decimal"
                    defaultValue={rate ? String(Number(rate.unitsPerUsd)) : ''}
                    placeholder="Sin tasa"
                  />
                </Field>
              ) : (
                <p key={currency} className="text-sm">
                  {RATE_LABELS[currency]}:{' '}
                  {rate ? (
                    String(Number(rate.unitsPerUsd))
                  ) : (
                    <span className="text-muted-foreground">sin tasa</span>
                  )}
                </p>
              );
            })}
          </div>
          {rates.length ? (
            <p className="text-xs text-muted-foreground">
              Actualizadas el {formatDate(rates[0]!.updatedAt)}
            </p>
          ) : null}
          {canManage ? (
            <div>
              <SubmitButton>Guardar tasas</SubmitButton>
            </div>
          ) : null}
        </ActionForm>
      </CardContent>
    </Card>
  );
}
