import type { RefundDuePayment } from '@vtp/shared-types';
import { PageTitle } from '@/components/layout/page-header';
import { RefundDueList } from '@/components/portal/payment-queues';
import { Card, CardDescription, CardTitle, CardContent } from '@/components/ui/card';
import { apiFetch } from '@/lib/server/api';
import { requirePlatformPermission } from '@/lib/server/session';
import { markRefunded } from '../settlements/actions';

export default async function AdminRefundsPage() {
  await requirePlatformPermission('finance.manage');
  const refunds = await apiFetch<RefundDuePayment[]>('/admin/refunds');
  return (
    <>
      <div className="flex flex-col gap-2">
        <PageTitle>Reembolsos</PageTitle>
        <p className="text-sm text-muted-foreground">
          Dinero que llegó y no pudo confirmar una reserva: llegó tarde, de menos, en otra moneda o
          para un pago anulado. Devuélvelo por el mismo medio y registra la referencia.
        </p>
      </div>
      <Card>
        <CardContent className="flex flex-col gap-4 p-6">
          <div className="flex flex-col gap-1">
            <CardTitle>Por reembolsar · {refunds.length}</CardTitle>
            <CardDescription>Los más antiguos primero.</CardDescription>
          </div>
          <RefundDueList refunds={refunds} markRefunded={markRefunded} showOperator />
        </CardContent>
      </Card>
    </>
  );
}
