import { formatPaymentAmount, networkClock, type Locale, type Payment } from '@vtp/shared-types';
import { Card, Subheading, Text, useColors } from '@vtp/mobile-core';
import { View } from 'react-native';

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

/** One datum of the receipt: a small label and the value under it (long references wrap). */
function Fact({ label, value }: { label: string; value: string | null }) {
  const colors = useColors();
  if (!value) return null;
  return (
    <View style={{ gap: 2 }}>
      <Text style={{ color: colors.muted, fontSize: 13 }}>{label}</Text>
      <Text selectable style={{ color: colors.text, fontSize: 17, fontWeight: '600' }}>
        {value}
      </Text>
    </View>
  );
}

export function PaymentReceipt({ payment, locale }: { payment: Payment; locale: Locale }) {
  const t = copy[locale];
  const hasRefund = payment.status === 'refund_due' || payment.status === 'refunded';
  const hasExcessRefund = Boolean(payment.excessRefundedAt);
  const hasExcess = Boolean(payment.excessAmount) || hasExcessRefund;
  const visible = payment.status === 'confirmed' || hasRefund || hasExcess;
  if (!visible) return null;

  const amount = (value: string | null | undefined) =>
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
      <Fact label={t.received} value={amount(payment.receivedAmount)} />
      <Fact
        label={t.paymentReference}
        value={payment.providerReference || payment.payerReference || null}
      />
      <Fact
        label={t.confirmedAt}
        value={payment.confirmedAt ? networkClock(payment.confirmedAt) : null}
      />
      {hasRefund ? <Fact label={t.refundAmount} value={amount(payment.refundAmount)} /> : null}
      <Fact
        label={t.refundDate}
        value={payment.refundedAt ? networkClock(payment.refundedAt) : null}
      />
      <Fact label={t.refundReference} value={payment.refundReference || null} />
      {hasExcess ? (
        <>
          <Subheading>{hasExcessRefund ? t.excessTitle : t.excessPendingTitle}</Subheading>
          <Fact label={t.excessAmount} value={amount(payment.excessAmount)} />
          <Fact
            label={t.excessDate}
            value={payment.excessRefundedAt ? networkClock(payment.excessRefundedAt) : null}
          />
          <Fact label={t.excessReference} value={payment.excessRefundReference || null} />
        </>
      ) : null}
    </Card>
  );
}
