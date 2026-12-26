import {
  addDaysIso,
  CURRENCIES,
  formatMoney,
  MAX_OWN_RIDE_PASSENGERS,
  OWN_RIDE_METHOD_LABELS,
  OWN_RIDE_METHODS,
  OWN_RIDE_MODE_LABELS,
  OWN_RIDE_MODES,
  todayInVenezuela,
  type ProfitSummary,
} from '@vtp/shared-types';
import { Suspense } from 'react';
import { PageTitle } from '@/components/layout/page-header';
import { ActionForm, SubmitButton } from '@/components/portal/action-form';
import { HBars } from '@/components/portal/hbars';
import { TrendChart } from '@/components/charts/trend-chart';
import { Card, CardContent, CardDescription, CardTitle } from '@/components/ui/card';
import { Input, Select } from '@/components/ui/input';
import { Field } from '@/components/ui/label';
import { formatDate } from '@/lib/labels';
import { periodFromQuery } from '@/lib/period';
import { apiFetch } from '@/lib/server/api';
import { requireDriver } from '@/lib/server/portal-access';
import { addOwnRide, voidOwnRide } from './actions';
import { LoadingBlock } from '@/components/ui/loading-block';

export const metadata = { title: 'Mi ganancia' };

/** `/portal/profit`: the driver's own books, with what they did outside the platform. */
export default function ProfitPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return (
    <>
      <PageTitle>Mi ganancia</PageTitle>
      <Suspense fallback={<LoadingBlock />}>
        <Books searchParams={searchParams} />
      </Suspense>
    </>
  );
}

/** Every day from `from` to `to`, oldest first (the range is at most 31 days). */
function daysBetween(from: string, to: string): string[] {
  const days: string[] = [];
  for (let date = from; date <= to && days.length < 62; date = addDaysIso(date, 1)) days.push(date);
  return days;
}

async function Books({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireDriver();
  const { from, to } = periodFromQuery(await searchParams);
  const profit = await apiFetch<ProfitSummary>(`/me/profit?from=${from}&to=${to}`);
  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-muted-foreground">
        Del {formatDate(from)} al {formatDate(to)}. Solo tú ves esta cuenta.
      </p>
      <Card>
        <CardContent className="flex flex-col gap-3 p-6">
          <CardTitle>Te quedó</CardTitle>
          {profit.byCurrency.length === 0 ? (
            <CardDescription>Todavía no hay movimientos en este período.</CardDescription>
          ) : (
            profit.byCurrency.map((row) => (
              <div key={row.currency} className="flex flex-col gap-1">
                <p className="text-lg font-semibold">{formatMoney(row.net, row.currency)}</p>
                <p className="text-sm text-muted-foreground">
                  Con la plataforma {formatMoney(row.appEarned, row.currency)} · por tu cuenta{' '}
                  {formatMoney(row.own, row.currency)} · efectivo anotado{' '}
                  {formatMoney(row.cash, row.currency)} · gastos{' '}
                  {formatMoney(row.expenses, row.currency)}
                </p>
              </div>
            ))
          )}
          {CURRENCIES.map((currency) => {
            const rows = profit.ownByMethod.filter((m) => m.currency === currency);
            return rows.length ? (
              <div key={currency} className="flex flex-col gap-2">
                <p className="text-sm text-muted-foreground">
                  Por tu cuenta, por medio de pago ({currency})
                </p>
                <HBars
                  label={`Por tu cuenta por medio de pago en ${currency}`}
                  rows={rows
                    .sort((a, b) => Number(b.amount) - Number(a.amount))
                    .map((m) => ({
                      name: OWN_RIDE_METHOD_LABELS[m.method],
                      value: Number(m.amount),
                      text: `${formatMoney(m.amount, m.currency)} (${m.count})`,
                    }))}
                />
              </div>
            ) : null;
          })}
        </CardContent>
      </Card>

      {profit.byCurrency.map((row) => {
        const days = daysBetween(from, to).map((date) => {
          const day = profit.byDay.find((d) => d.date === date && d.currency === row.currency);
          return {
            label: new Date(`${date}T12:00:00-04:00`).toLocaleDateString('es-VE', {
              day: 'numeric',
              month: 'short',
            }),
            income: Number(day?.income ?? 0),
            expenses: Number(day?.expenses ?? 0),
          };
        });
        const money = (value: number) => formatMoney(value.toFixed(2), row.currency);
        return (
          <Card key={row.currency}>
            <CardContent className="flex flex-col gap-4 p-6">
              <CardTitle>Día por día ({row.currency})</CardTitle>
              <div className="flex flex-col gap-2">
                <p className="text-sm text-muted-foreground">Lo que entró</p>
                <TrendChart
                  label={`Ingresos por día en ${row.currency}`}
                  format={money}
                  points={days.map((d) => ({ label: d.label, value: d.income }))}
                />
              </div>
              {days.some((d) => d.expenses > 0) ? (
                <div className="flex flex-col gap-2">
                  <p className="text-sm text-muted-foreground">Gastos</p>
                  <TrendChart
                    label={`Gastos por día en ${row.currency}`}
                    format={money}
                    points={days.map((d) => ({ label: d.label, value: d.expenses }))}
                  />
                </div>
              ) : null}
            </CardContent>
          </Card>
        );
      })}

      <Card>
        <CardContent className="flex flex-col gap-3 p-6">
          <CardTitle>Anotar una carrera por mi cuenta</CardTitle>
          <CardDescription>
            Para lo que hiciste por fuera de la plataforma. Es solo tuyo: no cuenta para reportes de
            ninguna empresa, ni para tu nivel, reputación o financiamiento.
          </CardDescription>
          <ActionForm action={addOwnRide} resetOnSuccess>
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label="Servicio" htmlFor="mode">
                <Select id="mode" name="mode" defaultValue="taxi">
                  {OWN_RIDE_MODES.map((mode) => (
                    <option key={mode} value={mode}>
                      {OWN_RIDE_MODE_LABELS[mode]}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Cómo te pagaron" htmlFor="paymentMethod">
                <Select id="paymentMethod" name="paymentMethod" defaultValue="cash">
                  {OWN_RIDE_METHODS.map((method) => (
                    <option key={method} value={method}>
                      {OWN_RIDE_METHOD_LABELS[method]}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Moneda" htmlFor="currency">
                <Select id="currency" name="currency" defaultValue="USD">
                  {CURRENCIES.map((currency) => (
                    <option key={currency} value={currency}>
                      {currency}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Total cobrado" htmlFor="amount">
                <Input id="amount" name="amount" inputMode="decimal" required />
              </Field>
              <Field label="Pasajeros (opcional)" htmlFor="passengers">
                <Input
                  id="passengers"
                  name="passengers"
                  type="number"
                  min={1}
                  max={MAX_OWN_RIDE_PASSENGERS}
                />
              </Field>
              <Field label="Fecha" htmlFor="occurredOn">
                <Input
                  id="occurredOn"
                  name="occurredOn"
                  type="date"
                  max={todayInVenezuela()}
                  defaultValue={todayInVenezuela()}
                />
              </Field>
            </div>
            <Field label="Nota (opcional)" htmlFor="note">
              <Input id="note" name="note" maxLength={120} />
            </Field>
            <SubmitButton>Guardar carrera</SubmitButton>
          </ActionForm>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="flex flex-col gap-3 p-6">
          <CardTitle>Mis carreras por mi cuenta</CardTitle>
          {profit.ownRides.length === 0 ? (
            <CardDescription>No anotaste carreras en este período.</CardDescription>
          ) : (
            <ul className="flex flex-col divide-y">
              {profit.ownRides.map((ride) => (
                <li
                  key={ride.id}
                  className="flex flex-wrap items-center justify-between gap-2 py-2"
                >
                  <div className="flex flex-col">
                    <span className="font-medium">
                      {OWN_RIDE_MODE_LABELS[ride.mode]} · {formatMoney(ride.amount, ride.currency)}
                    </span>
                    <span className="text-sm text-muted-foreground">
                      {formatDate(ride.occurredOn)} · {OWN_RIDE_METHOD_LABELS[ride.paymentMethod]} ·{' '}
                      {ride.passengers} pasajero{ride.passengers === 1 ? '' : 's'}
                      {ride.note ? ` · ${ride.note}` : ''}
                    </span>
                  </div>
                  <ActionForm action={voidOwnRide} hidden={{ id: ride.id }}>
                    <SubmitButton
                      confirm="Se borra este viaje de tus ganancias."
                      confirmTitle="¿Borrar el viaje?"
                      confirmLabel="Sí, borrar"
                      size="sm"
                      variant="outline"
                    >
                      Borrar
                    </SubmitButton>
                  </ActionForm>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
