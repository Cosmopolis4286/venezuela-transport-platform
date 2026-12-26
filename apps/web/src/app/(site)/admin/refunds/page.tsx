import type { RefundDuePayment } from '@vtp/shared-types';
import type { Metadata } from 'next';
import { Suspense } from 'react';
import { PageTitle } from '@/components/layout/page-header';
import { PortalStat, PortalStats } from '@/components/layout/portal-stat';
import { RefundDueList } from '@/components/portal/payment-queues';
import { Card, CardDescription, CardTitle, CardContent } from '@/components/ui/card';
import { LoadingBlock } from '@/components/ui/loading-block';
import { currentTime } from '@/lib/clock';
import { agoLabel } from '@/lib/problems';
import { apiFetch } from '@/lib/server/api';
import { requirePlatformPermission } from '@/lib/server/session';
import { markRefunded } from '../settlements/actions';

export const metadata: Metadata = { title: 'Reembolsos' };

export default function AdminRefundsPage() {
  return (
    <Suspense fallback={<LoadingBlock />}>
      <Refunds />
    </Suspense>
  );
}

async function Refunds() {
  await requirePlatformPermission('finance.manage');
  const refunds = await apiFetch<RefundDuePayment[]>('/admin/refunds');
  const now = new Date(currentTime());
  // What has to go back, per currency: never add different currencies together.
  const totals = new Map<string, number>();
  for (const refund of refunds) {
    totals.set(refund.currency, (totals.get(refund.currency) ?? 0) + Number(refund.refundAmount));
  }
  const oldest = refunds.length
    ? refunds.reduce((a, b) => (Date.parse(b.createdAt) < Date.parse(a.createdAt) ? b : a))
    : null;
  return (
    <>
      <div className="flex flex-col gap-2">
        <PageTitle>Reembolsos</PageTitle>
        <p className="text-sm text-muted-foreground">
          Dinero que llegó y no pudo confirmar una reserva: llegó tarde, de menos, en otra moneda o
          para un pago anulado. Devuélvelo por el mismo medio y registra la referencia.
        </p>
      </div>
      <PortalStats>
        <PortalStat
          label="Por reembolsar"
          value={refunds.length}
          tone={refunds.length ? 'warning' : 'default'}
          note={
            oldest
              ? `El más antiguo: ${agoLabel(oldest.createdAt, now).replace('hace ', '')}`
              : 'Nada pendiente'
          }
        />
        <PortalStat
          label="Por cancelación"
          value={refunds.filter((refund) => refund.cancellation).length}
          note="El pasajero canceló una reserva pagada"
        />
        <PortalStat
          label="Excedentes"
          value={refunds.filter((refund) => refund.excess).length}
          note="Pagó de más; la reserva sigue confirmada"
        />
        <PortalStat
          label="Monto a devolver"
          value={
            totals.size
              ? [...totals]
                  .map(([currency, amount]) => `${amount.toFixed(2)} ${currency}`)
                  .join(' · ')
              : '—'
          }
        />
      </PortalStats>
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
