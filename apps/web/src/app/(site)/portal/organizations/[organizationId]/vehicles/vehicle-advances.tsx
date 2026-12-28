import {
  CURRENCIES,
  VEHICLE_ADVANCES_LIMIT,
  formatPaymentAmount,
  todayInVenezuela,
  type RecentDriver,
  type VehicleAdvance,
} from '@vtp/shared-types';
import { ActionForm, SubmitButton } from '@/components/portal/action-form';
import { Card, CardContent, CardDescription, CardTitle } from '@/components/ui/card';
import { Input, Select } from '@/components/ui/input';
import { Field } from '@/components/ui/label';
import { formatDate } from '@/lib/labels';
import { addDriverAdvance, removeDriverAdvance } from './actions';

/**
 * «Vales al conductor»: money the company handed the driver of this vehicle ahead of their share
 * (ADR-328). They do not lower the net; «Cierre del día por carro» takes them off the driver's
 * share. `finance.manage` writes and deletes; `finance.view` only reads.
 */
export function VehicleAdvancesCard({
  advances,
  drivers,
  canManage,
  hidden,
}: {
  advances: VehicleAdvance[];
  /** Drivers of the company's recent trips, to tie the vale to their account (ADR-341). */
  drivers: RecentDriver[];
  canManage: boolean;
  hidden: Record<string, string>;
}) {
  return (
    <Card>
      <CardContent className="flex flex-col gap-4 p-6">
        <div className="flex flex-col gap-1">
          <CardTitle>Vales al conductor</CardTitle>
          <CardDescription>
            Lo que le diste al conductor por adelantado (para gasolina, comida…). Si eliges un
            conductor con cuenta, el vale le aparece en su app. No cuenta como gasto del vehículo:
            el cierre del día lo descuenta de lo que le toca al conductor. Se muestran los últimos{' '}
            {VEHICLE_ADVANCES_LIMIT}.
          </CardDescription>
        </div>
        {canManage ? (
          <ActionForm action={addDriverAdvance} hidden={hidden} resetOnSuccess>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Monto" htmlFor="advance-amount">
                <Input
                  id="advance-amount"
                  name="amount"
                  inputMode="decimal"
                  placeholder="10.00"
                  required
                />
              </Field>
              <Field label="Moneda" htmlFor="advance-currency">
                <Select id="advance-currency" name="currency" defaultValue="USD">
                  {CURRENCIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Día" htmlFor="advance-day">
                <Input
                  id="advance-day"
                  name="givenOn"
                  type="date"
                  max={todayInVenezuela()}
                  defaultValue={todayInVenezuela()}
                  required
                />
              </Field>
              <Field label="Conductor con cuenta (opcional)" htmlFor="advance-user">
                <Select id="advance-user" name="driverUserId" defaultValue="">
                  <option value="">Otro / sin cuenta</option>
                  {drivers.map((d) => (
                    <option key={d.userId} value={d.userId}>
                      {d.name}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Nombre, si no tiene cuenta (opcional)" htmlFor="advance-driver">
                <Input id="advance-driver" name="driverName" maxLength={120} />
              </Field>
              <Field label="Nota (opcional)" htmlFor="advance-note">
                <Input id="advance-note" name="note" maxLength={120} placeholder="Gasolina" />
              </Field>
            </div>
            <SubmitButton size="sm">Anotar vale</SubmitButton>
          </ActionForm>
        ) : null}
        {advances.length ? (
          <ul className="flex flex-col divide-y text-sm">
            {advances.map((a) => (
              <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span>
                  <strong className="tabular-nums">
                    {formatPaymentAmount(a.amount, a.currency)}
                  </strong>
                  {' · '}
                  {formatDate(a.givenOn)}
                  {a.driverName ? ` · ${a.driverName}` : ''}
                  {a.note ? ` · ${a.note}` : ''}
                </span>
                {canManage ? (
                  <ActionForm action={removeDriverAdvance} hidden={{ ...hidden, advanceId: a.id }}>
                    <SubmitButton
                      confirm="El cierre de ese día volverá a darle al conductor todo lo que le toca."
                      confirmTitle="¿Quitar el vale?"
                      confirmLabel="Sí, quitar"
                      size="sm"
                      variant="ghost"
                    >
                      Quitar
                    </SubmitButton>
                  </ActionForm>
                ) : null}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">Sin vales anotados.</p>
        )}
      </CardContent>
    </Card>
  );
}
