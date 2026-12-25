'use client';

import {
  formatPaymentAmount,
  matchStatement,
  MAX_BULK_CONFIRM,
  PAYMENT_METHOD_LABELS,
  type PaymentReview,
  type StatementMatch,
} from '@vtp/shared-types';
import { useMemo, useState } from 'react';
import type { FormState } from '@/lib/form-state';
import { ActionForm, SubmitButton } from '@/components/portal/action-form';
import { Badge } from '@/components/ui/badge';

type Action = (state: FormState, form: FormData) => Promise<FormState>;

const MATCH_BADGE: Record<
  StatementMatch,
  { text: string; variant: 'success' | 'warning' | 'outline' }
> = {
  exact: { text: 'Coincide en el banco', variant: 'success' },
  amount_differs: { text: 'Monto distinto', variant: 'warning' },
  none: { text: 'No aparece', variant: 'outline' },
};

/**
 * «Conciliar con el banco» (ADR-285): the person pastes the movements copied from the bank and
 * sees which reported payments appear with the right amount. Nothing pasted leaves the browser;
 * the button only confirms the matching ones, one by one, through the same confirm as the list.
 */
export function StatementReconciler({
  queue,
  confirmMany,
  hidden = {},
}: {
  queue: PaymentReview[];
  confirmMany: Action;
  hidden?: Record<string, string>;
}) {
  const [statement, setStatement] = useState('');
  const reported = useMemo(() => queue.filter(({ payment }) => payment.payerReference), [queue]);
  const results = useMemo(
    () =>
      statement.trim()
        ? matchStatement(
            reported.map(({ payment }) => ({
              id: payment.id,
              reference: payment.payerReference ?? '',
              amount: payment.amount,
            })),
            statement,
          )
        : [],
    [reported, statement],
  );
  if (reported.length === 0) return null;
  const byId = new Map(results.map((r) => [r.id, r]));
  const exact = results.filter((r) => r.match === 'exact');
  const differs = results.filter((r) => r.match === 'amount_differs').length;
  const none = results.length - exact.length - differs;
  const toConfirm = exact.slice(0, MAX_BULK_CONFIRM);

  return (
    <details className="rounded-md border p-3">
      <summary className="cursor-pointer text-sm font-medium">
        Conciliar con el banco (pega tus movimientos)
      </summary>
      <div className="mt-3 flex flex-col gap-3">
        <label className="flex flex-col gap-1 text-sm">
          <span>
            Copia los movimientos de tu banco (uno por línea, con número de operación y monto) y
            pégalos aquí.
          </span>
          <textarea
            value={statement}
            onChange={(event) => setStatement(event.target.value)}
            rows={6}
            spellCheck={false}
            className="rounded-md border bg-background p-2 font-mono text-xs"
            placeholder={'12/11/2026  PAGO MOVIL  Ref 004455667788  Bs. 1.250,00'}
          />
          <span className="text-xs text-muted-foreground">
            Lo que pegas solo se usa en esta pantalla: no se guarda ni se envía a ningún lado.
          </span>
        </label>
        {results.length ? (
          <>
            <p role="status" className="text-sm">
              {exact.length} coinciden · {differs} con monto distinto · {none} no aparecen
            </p>
            <ul className="flex flex-col divide-y text-sm">
              {reported.map(({ payment }) => {
                const result = byId.get(payment.id);
                const badge = MATCH_BADGE[result?.match ?? 'none'];
                return (
                  <li key={payment.id} className="flex flex-wrap items-center gap-2 py-2">
                    <Badge variant={badge.variant}>{badge.text}</Badge>
                    <span>
                      {formatPaymentAmount(payment.amount, payment.currency)} ·{' '}
                      {PAYMENT_METHOD_LABELS[payment.method]} · operación {payment.payerReference}
                    </span>
                    {result?.match === 'amount_differs' ? (
                      <span className="text-muted-foreground">
                        la línea del banco trae {result.lineAmounts.join(', ')}: revísalo a mano
                      </span>
                    ) : null}
                  </li>
                );
              })}
            </ul>
            {exact.length ? (
              <ActionForm action={confirmMany} hidden={hidden}>
                {toConfirm.map((r) => (
                  <input key={r.id} type="hidden" name="paymentId" value={r.id} />
                ))}
                <div className="flex flex-wrap items-center gap-3">
                  <SubmitButton
                    size="sm"
                    confirm={`Se confirmarán ${toConfirm.length} pagos con el monto exacto. Confirma solo si tu banco muestra ese dinero recibido.`}
                    confirmTitle="¿Confirmar los que coinciden?"
                    confirmLabel="Sí, confirmar"
                  >
                    Confirmar los {toConfirm.length} que coinciden
                  </SubmitButton>
                  {exact.length > MAX_BULK_CONFIRM ? (
                    <span className="text-xs text-muted-foreground">
                      Son más de {MAX_BULK_CONFIRM}: confirma estos y repite con el resto.
                    </span>
                  ) : null}
                </div>
              </ActionForm>
            ) : null}
          </>
        ) : null}
      </div>
    </details>
  );
}
