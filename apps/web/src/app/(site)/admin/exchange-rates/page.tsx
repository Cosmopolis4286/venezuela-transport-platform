import {
  MANUAL_RATE_CURRENCIES,
  networkClock,
  PLATFORM_RATE_MAX_HOURS,
  toNetworkIso,
  type ExchangeRate,
  type RateCurrency,
} from '@vtp/shared-types';
import { Suspense } from 'react';
import { PageTitle } from '@/components/layout/page-header';
import { ActionForm, SubmitButton } from '@/components/portal/action-form';
import { OfficialRate } from '@/components/portal/official-rate';
import { RateHistoryPanel } from '@/components/portal/rate-history';
import { Card, CardContent, CardDescription, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Field } from '@/components/ui/label';
import { apiFetch } from '@/lib/server/api';
import { requirePlatformPermission } from '@/lib/server/session';
import { savePlatformRates } from './actions';

const RATE_LABELS: Record<RateCurrency, string> = {
  VES: 'Bolívares (Bs.) por dólar — pago móvil y transferencia',
  BRL: 'Reales (R$) por dólar — PIX',
};

/**
 * The platform's exchange rates (ADR-048, ADR-227): the official ones that update themselves and
 * the hand-written fallbacks. They convert the price of trip packs when they are paid.
 */
export default function ExchangeRatesPage() {
  return (
    <Suspense fallback={null}>
      <Rates />
    </Suspense>
  );
}

async function Rates() {
  await requirePlatformPermission('finance.manage');
  const rates = await apiFetch<ExchangeRate[]>('/admin/exchange-rates');
  const rateFor = (currency: RateCurrency) => rates.find((r) => r.currency === currency);
  const latest = rates.length ? Math.max(...rates.map((r) => Date.parse(r.updatedAt))) : null;

  return (
    <>
      <div className="flex flex-col gap-2">
        <PageTitle>Tasas de cambio</PageTitle>
        <p className="text-sm text-muted-foreground">
          Convierten a bolívares y reales lo que la plataforma cobra en dólares, como el precio de
          los paquetes de viajes. Las oficiales se actualizan solas; la que escribas aquí es solo un
          respaldo.
        </p>
      </div>

      <RateHistoryPanel />

      <Card>
        <CardContent className="flex flex-col gap-4 p-6">
          <div className="flex flex-col gap-1">
            <CardTitle>Tasas oficiales (automáticas)</CardTitle>
            <CardDescription>
              Los bolívares usan siempre la tasa oficial del BCV y los reales (PIX) la oficial del
              Banco Central do Brasil. USDT se cobra 1:1 con el dólar.
            </CardDescription>
          </div>
          <OfficialRate />
        </CardContent>
      </Card>

      <Card>
        <CardContent className="flex flex-col gap-4 p-6">
          <div className="flex flex-col gap-1">
            <CardTitle>Tasas de respaldo (a mano)</CardTitle>
            <CardDescription>
              Valen para todas las empresas y para la plataforma. Solo se usan si no hay una tasa
              oficial reciente: sin ninguna, o con una de más de {PLATFORM_RATE_MAX_HOURS} horas,
              PIX no se ofrece.
              {latest
                ? ` Última actualización: ${networkClock(new Date(latest).toISOString())} del ${toNetworkIso(new Date(latest).toISOString()).slice(0, 10)}.`
                : ''}
            </CardDescription>
          </div>
          <ActionForm action={savePlatformRates}>
            <div className="grid gap-3 sm:grid-cols-2">
              {MANUAL_RATE_CURRENCIES.map((currency) => (
                <Field key={currency} label={RATE_LABELS[currency]} htmlFor={`rate-${currency}`}>
                  <Input
                    id={`rate-${currency}`}
                    name={`rate:${currency}`}
                    inputMode="decimal"
                    defaultValue={
                      rateFor(currency) ? String(Number(rateFor(currency)!.unitsPerUsd)) : ''
                    }
                    placeholder="Sin tasa"
                  />
                </Field>
              ))}
            </div>
            <div>
              <SubmitButton
                variant="outline"
                confirm="Estas tasas convierten el precio en dólares cuando no hay una oficial reciente. Revisa que los números sean bolívares y reales por un dólar."
                confirmTitle="¿Guardar las tasas de respaldo?"
                confirmLabel="Sí, guardar"
              >
                Guardar tasas
              </SubmitButton>
            </div>
          </ActionForm>
        </CardContent>
      </Card>
    </>
  );
}
