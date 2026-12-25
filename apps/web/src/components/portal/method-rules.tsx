import { PAYMENT_METHOD_LABELS, type PaymentMethodRule } from '@vtp/shared-types';
import { ActionForm, SubmitButton } from '@/components/portal/action-form';
import type { FormState } from '@/lib/form-state';

type Action = (state: FormState, form: FormData) => Promise<FormState>;

function status(rule: PaymentMethodRule, forOrganization: boolean): string {
  if (!rule.platformEnabled) return 'bloqueado por la plataforma';
  if (rule.organizationEnabled === false) return 'bloqueado para esta empresa';
  if (rule.organizationDisabled) return 'apagado por la empresa';
  return forOrganization ? 'permitido' : 'permitido para todos';
}

/**
 * Which payment methods are allowed (ADR-103). `save` is null when the viewer may only look. A
 * method also needs an active receiving account to be offered; cash is not listed: it has no switch.
 */
export function PaymentMethodRules({
  rules,
  save,
  choose = null,
  hidden = {},
  forOrganization = false,
}: {
  rules: PaymentMethodRule[];
  save: Action | null;
  /** The organization's own switch (ADR-110), for a method the platform and admin released. */
  choose?: Action | null;
  hidden?: Record<string, string>;
  forOrganization?: boolean;
}) {
  return (
    <ul className="flex flex-col divide-y">
      {rules.map((rule) => {
        // Here the admin sets one level: the platform's, or this organization's.
        const current = forOrganization ? rule.organizationEnabled !== false : rule.platformEnabled;
        return (
          <li key={rule.method} className="flex flex-wrap items-center justify-between gap-3 py-3">
            <p className="font-medium">
              {PAYMENT_METHOD_LABELS[rule.method]} ·{' '}
              <span className={rule.allowed ? '' : 'text-destructive'}>
                {status(rule, forOrganization)}
              </span>
            </p>
            {save ? (
              <ActionForm
                action={save}
                hidden={{ ...hidden, method: rule.method, enabled: String(!current) }}
              >
                <SubmitButton
                  confirm={
                    current
                      ? 'Se bloquea este método para la empresa: sus pasajeros dejan de poder pagar con él.'
                      : undefined
                  }
                  confirmTitle="¿Bloquear el método?"
                  confirmLabel="Sí, bloquear"
                  size="sm"
                  variant="outline"
                >
                  {current ? 'Bloquear' : 'Permitir'}
                </SubmitButton>
              </ActionForm>
            ) : choose && rule.platformEnabled && rule.organizationEnabled !== false ? (
              <ActionForm
                action={choose}
                hidden={{ ...hidden, method: rule.method, use: String(rule.organizationDisabled) }}
              >
                <SubmitButton size="sm" variant="outline">
                  {rule.organizationDisabled ? 'Volver a usar' : 'Dejar de usar'}
                </SubmitButton>
              </ActionForm>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}
