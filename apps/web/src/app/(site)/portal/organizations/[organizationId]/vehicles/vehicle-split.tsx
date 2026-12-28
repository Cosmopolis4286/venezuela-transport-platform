import {
  CURRENCIES,
  SPLIT_MODES,
  formatPaymentAmount,
  type DayCloseSplit,
  type SplitMode,
  type SplitRule,
} from '@vtp/shared-types';
import Link from 'next/link';
import { ActionForm, SubmitButton } from '@/components/portal/action-form';
import { Card, CardContent, CardDescription, CardTitle } from '@/components/ui/card';
import { Input, Select } from '@/components/ui/input';
import { Field } from '@/components/ui/label';
import { clearSplitRule, saveSplitRule } from './actions';

const MODE_LABELS: Record<SplitMode, string> = {
  percent: 'Porcentaje del neto para el dueño',
  quota: 'Cuota diaria que el conductor paga al dueño',
};

/** «60 % para el dueño» or «Cuota de US$ 15,00 por día»: what the rule says. */
export function describeRule(rule: SplitRule): string {
  return rule.mode === 'percent'
    ? `${Number(rule.ownerPercent)} % del neto para el dueño, el resto para el conductor`
    : `Cuota de ${formatPaymentAmount(rule.quotaAmount ?? '0', rule.quotaCurrency ?? 'USD')} por día para el dueño; el conductor se queda con el resto`;
}

/**
 * How a vehicle's net is shared between its owner and its driver in «Cierre del día por carro»
 * (ADR-327). `finance.manage` sets it; `finance.view` only reads.
 */
export function VehicleSplitCard({
  rule,
  balance,
  closeHref,
  canManage,
  hidden,
}: {
  rule: SplitRule | null;
  /** Where the driver's account stands today, carried days included (ADR-331). */
  balance: DayCloseSplit | null;
  closeHref: string;
  canManage: boolean;
  hidden: Record<string, string>;
}) {
  return (
    <Card>
      <CardContent className="flex flex-col gap-4 p-6">
        <div className="flex flex-col gap-1">
          <CardTitle>Reparto entre dueño y conductor</CardTitle>
          <CardDescription>
            Cómo se reparte el neto del día de este vehículo en «Cierre del día por carro». Una
            pérdida la lleva el dueño; las monedas no se convierten. Si dejas sin regla, el cierre
            solo muestra el neto.
          </CardDescription>
        </div>
        <p className="text-sm">
          {rule ? describeRule(rule) : 'Sin regla: el cierre del día no reparte el neto.'}
        </p>
        {balance ? (
          <div className="flex flex-col gap-1 rounded-md border px-3 py-2 text-sm">
            <span className="font-medium">Saldo del conductor hoy</span>
            <span className="tabular-nums">
              {balance.accumulated.length
                ? balance.accumulated
                    .map((r) => formatPaymentAmount(r.amount, r.currency))
                    .join(' · ')
                : 'Al día'}
              {balance.accumulated.some((r) => Number(r.amount) < 0) ? ' (debe la diferencia)' : ''}
            </span>
            <span className="text-xs text-muted-foreground">
              {balance.settledThrough
                ? `Cuentas saldadas hasta el ${balance.settledThrough}. `
                : 'Suma los últimos 31 días sin saldar. '}
              <Link href={closeHref} className="text-primary hover:underline">
                Ver el cierre del día
              </Link>{' '}
              para saldar cuentas.
            </span>
          </div>
        ) : null}
        {canManage ? (
          <ActionForm action={saveSplitRule} hidden={hidden}>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Cómo se reparte" htmlFor="split-mode">
                <Select id="split-mode" name="mode" defaultValue={rule?.mode ?? 'percent'}>
                  {SPLIT_MODES.map((m) => (
                    <option key={m} value={m}>
                      {MODE_LABELS[m]}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Porcentaje del dueño (0 a 100)" htmlFor="split-percent">
                <Input
                  id="split-percent"
                  name="ownerPercent"
                  inputMode="decimal"
                  defaultValue={rule?.ownerPercent ?? ''}
                  placeholder="60"
                />
              </Field>
              <Field label="Cuota diaria" htmlFor="split-quota">
                <Input
                  id="split-quota"
                  name="quotaAmount"
                  inputMode="decimal"
                  defaultValue={rule?.quotaAmount ?? ''}
                  placeholder="15.00"
                />
              </Field>
              <Field label="Moneda de la cuota" htmlFor="split-currency">
                <Select
                  id="split-currency"
                  name="quotaCurrency"
                  defaultValue={rule?.quotaCurrency ?? 'USD'}
                >
                  {CURRENCIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>
            <p className="text-xs text-muted-foreground">
              Se usa el porcentaje o la cuota, según lo que elijas arriba. La cuota se cobra los
              días en que el vehículo tuvo viajes, aunque el neto no la alcance.
            </p>
            <SubmitButton size="sm">Guardar regla</SubmitButton>
          </ActionForm>
        ) : null}
        {canManage && rule ? (
          <ActionForm action={clearSplitRule} hidden={hidden}>
            <SubmitButton
              confirm="El cierre del día dejará de repartir el neto de este vehículo."
              confirmTitle="¿Quitar la regla?"
              confirmLabel="Sí, quitar"
              size="sm"
              variant="ghost"
            >
              Quitar la regla
            </SubmitButton>
          </ActionForm>
        ) : null}
      </CardContent>
    </Card>
  );
}
