import {
  PAYMENT_ACCOUNT_FIELDS,
  PAYMENT_ACCOUNT_HINTS,
  PAYMENT_METHOD_LABELS,
  PAYMENT_METHODS,
  type PaymentAccount,
  type PaymentMethod,
  type PaymentMethodRule,
} from '@vtp/shared-types';
import { ChevronDown } from 'lucide-react';
import { ActionForm, SubmitButton } from '@/components/portal/action-form';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Field } from '@/components/ui/label';
import type { FormState } from '@/lib/form-state';

type Action = (state: FormState, form: FormData) => Promise<FormState>;

type Standing = {
  label: string;
  variant: 'success' | 'warning' | 'destructive' | 'secondary';
  /** What to do about it, when it is the company's to fix. */
  hint?: string;
};

/** Whether passengers can pay with a method right now, and why not. */
export function methodStanding(
  rule: PaymentMethodRule | undefined,
  account: PaymentAccount | undefined,
  collects: boolean,
): Standing {
  if (!rule || !rule.platformEnabled) {
    return { label: 'Bloqueado por VTP', variant: 'destructive' };
  }
  if (rule.organizationEnabled === false) {
    return { label: 'Bloqueado para tu empresa', variant: 'destructive' };
  }
  if (rule.organizationDisabled) {
    return {
      label: 'Apagado por ti',
      variant: 'secondary',
      hint: 'Vuelve a usarlo cuando quieras.',
    };
  }
  if (!collects) return { label: 'Disponible', variant: 'success' };
  if (!account)
    return { label: 'Falta la cuenta', variant: 'warning', hint: 'Regístrala para ofrecerlo.' };
  if (!account.active) {
    return { label: 'Cuenta inactiva', variant: 'warning', hint: 'Actívala para ofrecerlo.' };
  }
  return { label: 'Se ofrece', variant: 'success' };
}

/**
 * One compact list for what an operator decides about each payment method (ADR-103, ADR-110):
 * whether it offers it and the account where it is paid. The account form opens in place.
 */
export function OrganizationPaymentMethods({
  rules,
  accounts,
  collects,
  canManage,
  choose,
  save,
  remove,
  hidden,
}: {
  rules: PaymentMethodRule[];
  accounts: PaymentAccount[];
  /** The company collects with its own accounts (ADR-027). */
  collects: boolean;
  canManage: boolean;
  choose: Action;
  save: Action;
  remove: Action;
  hidden: Record<string, string>;
}) {
  const standings = PAYMENT_METHODS.map((method) => {
    const rule = rules.find((r) => r.method === method);
    const account = accounts.find((a) => a.method === method);
    return { method, rule, account, standing: methodStanding(rule, account, collects) };
  });
  const offered = standings.filter(
    (s) => s.standing.label === 'Se ofrece' || (!collects && s.standing.variant === 'success'),
  );
  return (
    <div className="flex flex-col gap-3">
      {collects && offered.length === 0 ? (
        <Alert variant="destructive">
          Tus pasajeros no pueden pagar en línea: ningún método está permitido y con una cuenta
          activa. Registra y activa una cuenta de un método permitido.
        </Alert>
      ) : null}
      <ul className="flex flex-col divide-y rounded-lg border">
        {standings.map(({ method, rule, account, standing }) => {
          const switchable =
            canManage && rule?.platformEnabled && rule.organizationEnabled !== false;
          return (
            <li key={method} className="flex flex-col">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2.5">
                <div className="flex min-w-0 flex-1 flex-col">
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">{PAYMENT_METHOD_LABELS[method]}</span>
                    <Badge variant={standing.variant}>{standing.label}</Badge>
                  </span>
                  <span className="truncate text-xs text-muted-foreground">
                    {summary(method, account) ?? standing.hint ?? 'Sin cuenta registrada.'}
                  </span>
                </div>
                {switchable ? (
                  <ActionForm
                    action={choose}
                    hidden={{ ...hidden, method, use: String(rule!.organizationDisabled) }}
                  >
                    <SubmitButton size="sm" variant="outline">
                      {rule!.organizationDisabled ? 'Volver a usar' : 'Dejar de usar'}
                    </SubmitButton>
                  </ActionForm>
                ) : null}
              </div>
              {canManage || account ? (
                <details className="group border-t bg-muted/30">
                  <summary className="flex cursor-pointer list-none items-center gap-1 px-3 py-1.5 text-xs font-medium text-muted-foreground hover:text-foreground">
                    <ChevronDown
                      aria-hidden
                      className="h-3.5 w-3.5 transition-transform group-open:rotate-180"
                    />
                    {canManage
                      ? account
                        ? 'Editar la cuenta'
                        : 'Registrar la cuenta'
                      : 'Ver la cuenta'}
                  </summary>
                  <div className="flex flex-col gap-3 px-3 pb-3 pt-1">
                    {canManage ? (
                      <AccountForm
                        method={method}
                        account={account}
                        save={save}
                        remove={remove}
                        hidden={hidden}
                      />
                    ) : (
                      <p className="text-sm">{summary(method, account)}</p>
                    )}
                  </div>
                </details>
              ) : null}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** «0102 – Banco de Venezuela · 0414-1234567 · V-12345678» */
function summary(method: PaymentMethod, account: PaymentAccount | undefined): string | null {
  if (!account) return null;
  return PAYMENT_ACCOUNT_FIELDS[method].map(({ key }) => account.fields[key] ?? '').join(' · ');
}

function AccountForm({
  method,
  account,
  save,
  remove,
  hidden,
}: {
  method: PaymentMethod;
  account: PaymentAccount | undefined;
  save: Action;
  remove: Action;
  hidden: Record<string, string>;
}) {
  return (
    <>
      <ActionForm action={save} hidden={{ ...hidden, method }}>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {PAYMENT_ACCOUNT_FIELDS[method].map(({ key, label }) => (
            <Field
              key={key}
              label={label}
              htmlFor={`${method}-${key}`}
              hint={PAYMENT_ACCOUNT_HINTS[method]?.[key]}
            >
              <Input
                id={`${method}-${key}`}
                name={key}
                required
                maxLength={120}
                defaultValue={account?.fields[key] ?? ''}
              />
            </Field>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="active" defaultChecked={account?.active ?? true} />
            Activa (se ofrece a los pasajeros)
          </label>
          <SubmitButton size="sm">Guardar</SubmitButton>
        </div>
      </ActionForm>
      {account ? (
        <ActionForm action={remove} hidden={{ ...hidden, method }}>
          <SubmitButton
            confirm="Se elimina esta cuenta de cobro y tus pasajeros ya no verán sus datos para pagar."
            confirmTitle="¿Eliminar la cuenta?"
            confirmLabel="Sí, eliminar"
            size="sm"
            variant="ghost"
            className="text-destructive"
          >
            Eliminar la cuenta
          </SubmitButton>
        </ActionForm>
      ) : null}
    </>
  );
}
