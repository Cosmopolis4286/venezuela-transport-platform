import {
  CURRENCIES,
  EXPENSE_KIND_LABELS,
  EXPENSE_KINDS,
  formatPaymentAmount,
  MAX_COVER_NOTE_LENGTH,
  MAX_EXPENSE_NOTE_LENGTH,
  todayInVenezuela,
  type SharedExpenseRef,
  type VehicleExpense,
} from '@vtp/shared-types';
import { ActionForm, SubmitButton } from '@/components/portal/action-form';
import { Card, CardContent, CardDescription, CardTitle } from '@/components/ui/card';
import { Input, Select } from '@/components/ui/input';
import { Field } from '@/components/ui/label';
import { formatDate } from '@/lib/labels';
import { Badge } from '@/components/ui/badge';
import {
  addVehicleExpense,
  dismissVehicleExpenseDuplicate,
  linkVehicleExpense,
  removeVehicleExpense,
  unlinkVehicleExpense,
} from './actions';

/** «Gasolina US$ 12,50 · 24 dic · Caracas → Mérida · Pedro Pérez», to pick the right one. */
function sharedLabel(ref: SharedExpenseRef): string {
  return [
    `${EXPENSE_KIND_LABELS[ref.kind]} ${formatPaymentAmount(ref.amount, ref.currency)}`,
    formatDate(ref.spentOn),
    ref.tripLabel,
    ref.driverName,
  ]
    .filter(Boolean)
    .join(' · ');
}

/**
 * What the company spends on one vehicle: fuel, parts, tolls… (ADR-290). Whoever has
 * `finance.manage` writes and deletes; `finance.view` only reads. These costs add to the ones
 * drivers share, in «Rentabilidad por unidad».
 */
export function VehicleExpensesCard({
  expenses,
  shared,
  canManage,
  hidden,
}: {
  expenses: VehicleExpense[];
  /** Costs drivers shared on this vehicle that no company cost covers yet (ADR-293). */
  shared: SharedExpenseRef[];
  canManage: boolean;
  hidden: Record<string, string>;
}) {
  return (
    <Card>
      <CardContent className="flex flex-col gap-4 p-6">
        <div className="flex flex-col gap-1">
          <CardTitle>Gastos de esta unidad</CardTitle>
          <CardDescription>
            Gasolina, repuestos, peajes y lo que la empresa pague por este vehículo. Se restan de lo
            que gana en «Rentabilidad por unidad». Si un conductor ya compartió el mismo gasto desde
            su app, dilo al guardar y se cuenta una sola vez.
          </CardDescription>
        </div>
        {canManage ? (
          <ActionForm action={addVehicleExpense} hidden={hidden} resetOnSuccess>
            <div className="grid items-end gap-3 sm:grid-cols-[10rem_8rem_6rem_10rem_1fr_auto]">
              <Field label="Qué fue" htmlFor="expense-kind">
                <Select id="expense-kind" name="kind" defaultValue="fuel">
                  {EXPENSE_KINDS.map((kind) => (
                    <option key={kind} value={kind}>
                      {EXPENSE_KIND_LABELS[kind]}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Monto" htmlFor="expense-amount">
                <Input id="expense-amount" name="amount" inputMode="decimal" required />
              </Field>
              <Field label="Moneda" htmlFor="expense-currency">
                <Select id="expense-currency" name="currency" defaultValue="USD">
                  {CURRENCIES.map((currency) => (
                    <option key={currency} value={currency}>
                      {currency}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Fecha" htmlFor="expense-date">
                <Input
                  id="expense-date"
                  type="date"
                  name="spentOn"
                  required
                  max={todayInVenezuela()}
                  defaultValue={todayInVenezuela()}
                />
              </Field>
              <Field label="Nota (opcional)" htmlFor="expense-note">
                <Input id="expense-note" name="note" maxLength={MAX_EXPENSE_NOTE_LENGTH} />
              </Field>
              <SubmitButton size="sm">Guardar gasto</SubmitButton>
            </div>
            {shared.length ? (
              <div className="mt-3 flex flex-col gap-2 rounded-md border border-amber-500/50 bg-amber-50 p-3 text-sm dark:bg-amber-950/20">
                <Field
                  label={`Los conductores compartieron ${shared.length} ${shared.length === 1 ? 'gasto' : 'gastos'} de esta unidad que ningún gasto de la empresa cubre. ¿Este es el mismo dinero?`}
                  htmlFor="expense-covers"
                >
                  <Select id="expense-covers" name="covers" required defaultValue="">
                    <option value="" disabled>
                      Elige una opción…
                    </option>
                    <option value="none">No, es otro gasto</option>
                    {shared.map((ref) => (
                      <option key={ref.id} value={ref.id}>
                        Sí, es: {sharedLabel(ref)}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field
                  label="Si el monto o el tipo no coinciden, ¿por qué?"
                  htmlFor="expense-cover-note"
                >
                  <Input
                    id="expense-cover-note"
                    name="coverNote"
                    maxLength={MAX_COVER_NOTE_LENGTH}
                    placeholder="Ej.: incluye propina, pago parcial, el conductor anotó mal"
                  />
                </Field>
                <span className="text-muted-foreground">
                  Si es el mismo, solo se resta el de la empresa; el del conductor deja de contarse.
                  Si los montos son distintos, escribe el motivo.
                </span>
              </div>
            ) : null}
          </ActionForm>
        ) : null}
        {expenses.length === 0 ? (
          <p className="text-sm text-muted-foreground">Todavía no hay gastos anotados.</p>
        ) : (
          <ul className="flex flex-col divide-y">
            {expenses.map((expense) => (
              <li key={expense.id} className="flex flex-wrap items-center gap-3 py-2 text-sm">
                <span className="w-24 text-muted-foreground">{formatDate(expense.spentOn)}</span>
                <span className="font-medium">{EXPENSE_KIND_LABELS[expense.kind]}</span>
                <span className="tabular-nums">
                  {formatPaymentAmount(expense.amount, expense.currency)}
                </span>
                {expense.note ? (
                  <span className="text-muted-foreground">{expense.note}</span>
                ) : null}
                {expense.createdByName ? (
                  <span className="text-xs text-muted-foreground">· {expense.createdByName}</span>
                ) : null}
                {expense.covers ? (
                  <Badge variant="secondary">Cubre un gasto del conductor: se cuenta una vez</Badge>
                ) : null}
                {!expense.covers && expense.possibleMatches.length ? (
                  <Badge variant="warning">Posible duplicado de un gasto del conductor</Badge>
                ) : null}
                {expense.covers && expense.coverAuto ? (
                  <Badge variant="secondary">Enlazado solo: eran idénticos</Badge>
                ) : null}
                {expense.covers ? (
                  <span className="basis-full text-xs text-muted-foreground">
                    El mismo dinero que compartió el conductor: {sharedLabel(expense.covers)}.
                    {expense.coverDifference
                      ? ` Difiere ${formatPaymentAmount(expense.coverDifference, expense.currency)}${expense.coverNote ? `: ${expense.coverNote}` : ''}. Se resta el de la empresa.`
                      : ''}
                  </span>
                ) : null}
                {canManage && expense.covers ? (
                  <ActionForm
                    action={unlinkVehicleExpense}
                    hidden={{ ...hidden, expenseId: expense.id }}
                  >
                    <SubmitButton
                      confirm="Los dos gastos, el de la empresa y el del conductor, vuelven a restarse."
                      confirmTitle="¿Quitar el enlace?"
                      confirmLabel="Sí, quitar"
                      size="sm"
                      variant="ghost"
                    >
                      Quitar enlace
                    </SubmitButton>
                  </ActionForm>
                ) : null}
                {canManage && !expense.covers && expense.possibleMatches.length ? (
                  <ActionForm
                    action={linkVehicleExpense}
                    hidden={{ ...hidden, expenseId: expense.id }}
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <Select
                        name="covers"
                        required
                        defaultValue={expense.possibleMatches[0]?.id}
                        aria-label="Gasto del conductor que es el mismo"
                        className="w-[28rem] max-w-full"
                      >
                        {expense.possibleMatches.map((ref) => (
                          <option key={ref.id} value={ref.id}>
                            {sharedLabel(ref)}
                          </option>
                        ))}
                      </Select>
                      <Input
                        name="coverNote"
                        maxLength={MAX_COVER_NOTE_LENGTH}
                        aria-label="Motivo si el monto o el tipo es distinto"
                        placeholder="Motivo, si el monto es distinto"
                        className="w-72 max-w-full"
                      />
                      <SubmitButton size="sm" variant="outline">
                        Es el mismo gasto
                      </SubmitButton>
                    </div>
                  </ActionForm>
                ) : null}
                {canManage && !expense.covers && expense.possibleMatches.length ? (
                  <ActionForm
                    action={dismissVehicleExpenseDuplicate}
                    hidden={{ ...hidden, expenseId: expense.id }}
                  >
                    <SubmitButton size="sm" variant="ghost">
                      No es duplicado
                    </SubmitButton>
                  </ActionForm>
                ) : null}
                {canManage ? (
                  <ActionForm
                    action={removeVehicleExpense}
                    hidden={{ ...hidden, expenseId: expense.id }}
                  >
                    <SubmitButton
                      confirm="Se borra este gasto y deja de restarse en la rentabilidad de la unidad."
                      confirmTitle="¿Borrar el gasto?"
                      confirmLabel="Sí, borrar"
                      size="sm"
                      variant="ghost"
                    >
                      Borrar
                    </SubmitButton>
                  </ActionForm>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
