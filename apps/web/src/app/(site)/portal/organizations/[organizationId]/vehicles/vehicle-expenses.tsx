import {
  CURRENCIES,
  EXPENSE_KIND_LABELS,
  EXPENSE_KINDS,
  formatPaymentAmount,
  MAX_EXPENSE_NOTE_LENGTH,
  todayInVenezuela,
  type VehicleExpense,
} from '@vtp/shared-types';
import { ActionForm, SubmitButton } from '@/components/portal/action-form';
import { Card, CardContent, CardDescription, CardTitle } from '@/components/ui/card';
import { Input, Select } from '@/components/ui/input';
import { Field } from '@/components/ui/label';
import { formatDate } from '@/lib/labels';
import { addVehicleExpense, removeVehicleExpense } from './actions';

/**
 * What the company spends on one vehicle: fuel, parts, tolls… (ADR-289). Whoever has
 * `finance.manage` writes and deletes; `finance.view` only reads. These costs add to the ones
 * drivers share, in «Rentabilidad por unidad».
 */
export function VehicleExpensesCard({
  expenses,
  canManage,
  hidden,
}: {
  expenses: VehicleExpense[];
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
            que gana en «Rentabilidad por unidad». Si un conductor ya comparte el mismo gasto desde
            su app, no lo anotes aquí: se contaría dos veces.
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
