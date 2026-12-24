import { MANUAL_RATE_CURRENCIES, type ExchangeRate, type RateCurrency } from '@vtp/shared-types';
import { Suspense } from 'react';
import { PageTitle } from '@/components/layout/page-header';
import { ActionForm, SubmitButton } from '@/components/portal/action-form';
import { OfficialRate } from '@/components/portal/official-rate';
import { Card, CardContent, CardDescription, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Field } from '@/components/ui/label';
import { LoadingBlock } from '@/components/ui/loading-block';
import { formatDate } from '@/lib/labels';
import { apiFetch } from '@/lib/server/api';
import { requireOrganizationPermission } from '@/lib/server/organization-access';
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
  const rates = await apiFetch<ExchangeRate[]>(`/organizations/${organizationId}/exchange-rates`);
  const rateFor = (currency: RateCurrency) => rates.find((r) => r.currency === currency);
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
