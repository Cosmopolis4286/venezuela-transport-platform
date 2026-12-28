import { formatPaymentAmount, networkClock, type Locale, type Payment } from '@vtp/shared-types';
import { Body, Card, Subheading } from '@vtp/mobile-core';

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

export function PaymentReceipt({ payment, locale }: { payment: Payment; locale: Locale }) {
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
    <Card>
      <Subheading>{title}</Subheading>
      {payment.receivedAmount ? (
        <Body>
          {t.received}: {amount(payment.receivedAmount)}
        </Body>
      ) : null}
      {payment.providerReference || payment.payerReference ? (
        <Body>
          {t.paymentReference}: {payment.providerReference || payment.payerReference}
        </Body>
      ) : null}
      {payment.confirmedAt ? (
        <Body>
          {t.confirmedAt}: {networkClock(payment.confirmedAt)}
        </Body>
      ) : null}
      {hasRefund && payment.refundAmount ? (
        <Body>
          {t.refundAmount}: {amount(payment.refundAmount)}
        </Body>
      ) : null}
      {payment.refundedAt ? (
        <Body>
          {t.refundDate}: {networkClock(payment.refundedAt)}
        </Body>
      ) : null}
      {payment.refundReference ? (
        <Body>
          {t.refundReference}: {payment.refundReference}
        </Body>
      ) : null}
      {hasExcess ? (
        <>
          <Subheading>{hasExcessRefund ? t.excessTitle : t.excessPendingTitle}</Subheading>
          {payment.excessAmount ? (
            <Body>
              {t.excessAmount}: {amount(payment.excessAmount)}
            </Body>
          ) : null}
          {payment.excessRefundedAt ? (
            <Body>
              {t.excessDate}: {networkClock(payment.excessRefundedAt)}
            </Body>
          ) : null}
          {payment.excessRefundReference ? (
            <Body>
              {t.excessReference}: {payment.excessRefundReference}
            </Body>
          ) : null}
        </>
      ) : null}
    </Card>
  );
}
