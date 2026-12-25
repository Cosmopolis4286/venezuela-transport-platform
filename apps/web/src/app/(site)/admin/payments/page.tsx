import {
  PAYMENT_REVIEW_HOLD_HOURS,
  type PaymentAccount,
  type PaymentCollectionGaps,
  type PaymentMethodRule,
  type PaymentReview,
} from '@vtp/shared-types';
import { PageTitle } from '@/components/layout/page-header';
import { Alert } from '@/components/ui/alert';
import { PaymentMethodRules } from '@/components/portal/method-rules';
import { PaymentAccountsEditor, PaymentReviewList } from '@/components/portal/payment-queues';
import { StatementReconciler } from '@/components/portal/statement-reconciler';
import { Clock, Landmark } from 'lucide-react';
import { PortalStat, PortalStats } from '@/components/layout/portal-stat';
import { Card, CardDescription, CardTitle, CardContent } from '@/components/ui/card';
import { apiFetch } from '@/lib/server/api';
import { requirePlatformPermission } from '@/lib/server/session';
import { userHasPermission } from '@vtp/shared-types';
import {
  confirmMatching,
  confirmPayment,
  rejectPayment,
  removeAccount,
  saveAccount,
  setMethodRule,
} from './actions';

export default async function AdminPaymentsPage() {
  const user = await requirePlatformPermission('finance.manage');
  // Only administrators see and change which methods are allowed (ADR-102).
  const canAllow = userHasPermission(user, 'payment-methods.manage');
  const [queue, accounts, rules, gaps] = await Promise.all([
    apiFetch<PaymentReview[]>('/admin/payments/review'),
    apiFetch<PaymentAccount[]>('/admin/payment-accounts'),
    canAllow ? apiFetch<PaymentMethodRule[]>('/admin/payment-methods') : Promise.resolve(null),
    apiFetch<PaymentCollectionGaps>('/admin/payment-collection-gaps'),
  ]);
  return (
    <>
      <div className="flex flex-col gap-2">
        <PageTitle>Pagos</PageTitle>
        <p className="text-sm text-muted-foreground">
          Los pasajeros pagan a las cuentas de la plataforma y escriben el número de operación.
          Búscalo en el banco o la billetera y confirma o rechaza. Mientras esperan, sus puestos
          quedan apartados hasta {PAYMENT_REVIEW_HOLD_HOURS} horas (nunca después de la salida).
        </p>
      </div>

      {gaps.platformHasNoAccounts ? (
        <Alert variant="destructive">
          La plataforma no tiene ninguna cuenta de cobro activa: las empresas que cobran por la
          plataforma no pueden recibir pagos en línea y los pasajeros no pueden reservar en la web.
          Activa al menos una cuenta (abajo).
        </Alert>
      ) : null}
      {gaps.operators.length ? (
        <Alert variant="destructive">
          Estas empresas cobran con sus propias cuentas y no tienen ninguna activa, así que sus
          pasajeros no pueden pagar en línea: {gaps.operators.map((o) => o.name).join(', ')}.
          Pídeles que activen una cuenta o devuélveles el cobro a la plataforma.
        </Alert>
      ) : null}

      <PortalStats>
        <PortalStat
          icon={Clock}
          tint="amber"
          label="Por verificar"
          value={queue.length}
          note={queue.length ? 'Los más antiguos primero' : 'Nada pendiente'}
          tone={queue.length ? 'warning' : 'default'}
        />
        <PortalStat icon={Landmark} tint="blue" label="Cuentas de cobro" value={accounts.length} />
      </PortalStats>

      <Card>
        <CardContent className="flex flex-col gap-4 p-6">
          <div className="flex flex-col gap-1">
            <CardTitle>Por verificar · {queue.length}</CardTitle>
            <CardDescription>Los más antiguos primero.</CardDescription>
          </div>
          <StatementReconciler queue={queue} confirmMany={confirmMatching} />
          <PaymentReviewList
            queue={queue}
            confirm={confirmPayment}
            reject={rejectPayment}
            showOperator
          />
        </CardContent>
      </Card>

      {rules ? (
        <Card>
          <CardContent className="flex flex-col gap-4 p-6">
            <div className="flex flex-col gap-1">
              <CardTitle>Métodos de pago permitidos</CardTitle>
              <CardDescription>
                Un método bloqueado aquí no se ofrece a nadie, aunque tenga cuenta activa. Para
                liberar o frenar un método en una sola empresa, ve a su pantalla de Liquidaciones.
                El efectivo (pagar al abordar) no se puede apagar.
              </CardDescription>
            </div>
            <PaymentMethodRules rules={rules} save={setMethodRule} />
          </CardContent>
        </Card>
      ) : null}
      <Card>
        <CardContent className="flex flex-col gap-4 p-6">
          <div className="flex flex-col gap-1">
            <CardTitle>Cuentas de cobro</CardTitle>
            <CardDescription>
              Los pasajeros ven estos datos al pagar. Solo se ofrecen los métodos con una cuenta
              activa.
            </CardDescription>
          </div>
          <PaymentAccountsEditor accounts={accounts} save={saveAccount} remove={removeAccount} />
        </CardContent>
      </Card>
    </>
  );
}
