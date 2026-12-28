import { formatPaymentAmount, networkClock, type Locale, type Payment } from '@vtp/shared-types';

const copy: Record<
  Locale,
  {
    paymentTitle: string;
    refundDueTitle: string;
    refundTitle: string;
    excessTitle: string;
    excessPendingTitle: string;
    received: string;
    paymentReference: string;
    confirmedAt: string;
    refundAmount: string;
    refundDate: string;
    refundReference: string;
    excessAmount: string;
    excessDate: string;
    excessReference: string;
  }
> = {
  es: {
    paymentTitle: 'Comprobante del pago',
    refundDueTitle: 'Reembolso pendiente',
    refundTitle: 'Comprobante del reembolso',
    excessTitle: 'Devolución del excedente',
    excessPendingTitle: 'Excedente pendiente de devolver',
    received: 'Monto recibido',
    paymentReference: 'Referencia de pago',
    confirmedAt: 'Pago confirmado',
    refundAmount: 'Monto devuelto',
    refundDate: 'Fecha del reembolso',
    refundReference: 'Referencia del reembolso',
    excessAmount: 'Excedente devuelto',
    excessDate: 'Fecha de devolución',
    excessReference: 'Referencia de devolución',
  },
  en: {
    paymentTitle: 'Payment receipt',
    refundDueTitle: 'Refund pending',
    refundTitle: 'Refund receipt',
    excessTitle: 'Overpayment refund',
    excessPendingTitle: 'Overpayment refund pending',
    received: 'Amount received',
    paymentReference: 'Payment reference',
    confirmedAt: 'Payment confirmed',
    refundAmount: 'Refunded amount',
    refundDate: 'Refund date',
    refundReference: 'Refund reference',
    excessAmount: 'Excess amount returned',
    excessDate: 'Return date',
    excessReference: 'Return reference',
  },
  'pt-BR': {
    paymentTitle: 'Comprovante do pagamento',
    refundDueTitle: 'Reembolso pendente',
    refundTitle: 'Comprovante do reembolso',
    excessTitle: 'Devolução do valor excedente',
    excessPendingTitle: 'Devolução do excedente pendente',
    received: 'Valor recebido',
    paymentReference: 'Referência do pagamento',
    confirmedAt: 'Pagamento confirmado',
    refundAmount: 'Valor devolvido',
    refundDate: 'Data do reembolso',
    refundReference: 'Referência do reembolso',
    excessAmount: 'Valor excedente devolvido',
    excessDate: 'Data da devolução',
    excessReference: 'Referência da devolução',
  },
};

export function BookingPaymentReceipt({ payment, locale }: { payment: Payment; locale: Locale }) {
  const t = copy[locale];
  const hasRefund = payment.status === 'refund_due' || payment.status === 'refunded';
  const hasExcessRefund = Boolean(payment.excessRefundedAt);
  const hasExcess = Boolean(payment.excessAmount) || hasExcessRefund;
  const visible = payment.status === 'confirmed' || hasRefund || hasExcess;
  if (!visible) return null;

  const amount = (value: string | null) =>
    value ? formatPaymentAmount(value, payment.currency, locale) : null;
  const title =
    payment.status === 'refunded'
      ? t.refundTitle
      : payment.status === 'refund_due'
        ? t.refundDueTitle
        : t.paymentTitle;

  return (
    <section
      aria-labelledby="booking-payment-receipt-title"
      className="rounded-xl border p-4 sm:p-5"
    >
      <h2 id="booking-payment-receipt-title" className="mb-2 text-lg font-semibold">
        {title}
      </h2>
      <dl className="grid gap-2 text-sm">
        {payment.receivedAmount ? (
          <div>
            <dt className="text-muted-foreground">{t.received}</dt>
            <dd className="font-medium">{amount(payment.receivedAmount)}</dd>
          </div>
        ) : null}
        {payment.providerReference || payment.payerReference ? (
          <div>
            <dt className="text-muted-foreground">{t.paymentReference}</dt>
            <dd className="font-medium">{payment.providerReference || payment.payerReference}</dd>
          </div>
        ) : null}
        {payment.confirmedAt ? (
          <div>
            <dt className="text-muted-foreground">{t.confirmedAt}</dt>
            <dd className="font-medium">{networkClock(payment.confirmedAt)}</dd>
          </div>
        ) : null}
        {hasRefund && payment.refundAmount ? (
          <div>
            <dt className="text-muted-foreground">{t.refundAmount}</dt>
            <dd className="font-medium">{amount(payment.refundAmount)}</dd>
          </div>
        ) : null}
        {payment.refundedAt ? (
          <div>
            <dt className="text-muted-foreground">{t.refundDate}</dt>
            <dd className="font-medium">{networkClock(payment.refundedAt)}</dd>
          </div>
        ) : null}
        {payment.refundReference ? (
          <div>
            <dt className="text-muted-foreground">{t.refundReference}</dt>
            <dd className="font-medium">{payment.refundReference}</dd>
          </div>
        ) : null}
      </dl>
      {hasExcess ? (
        <div className="mt-4 border-t pt-3">
          <h3 className="mb-2 font-semibold">{t.excessTitle}</h3>
          <dl className="grid gap-2 text-sm">
            {payment.excessAmount ? (
              <div>
                <dt className="text-muted-foreground">{t.excessAmount}</dt>
                <dd className="font-medium">{amount(payment.excessAmount)}</dd>
              </div>
            ) : null}
            {payment.excessRefundedAt ? (
              <div>
                <dt className="text-muted-foreground">{t.excessDate}</dt>
                <dd className="font-medium">{networkClock(payment.excessRefundedAt)}</dd>
              </div>
            ) : null}
            {payment.excessRefundReference ? (
              <div>
                <dt className="text-muted-foreground">{t.excessReference}</dt>
                <dd className="font-medium">{payment.excessRefundReference}</dd>
              </div>
            ) : null}
          </dl>
        </div>
      ) : null}
    </section>
  );
}
