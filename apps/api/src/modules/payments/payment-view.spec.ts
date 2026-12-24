import { toPayment } from './payment-view.js';
import type { PaymentRow } from './payments.schema.js';

describe('toPayment refund receipt', () => {
  const base = {
    id: 'payment-1',
    bookingId: 'booking-1',
    tripPackId: null,
    tourismBookingId: null,
    method: 'bank_transfer',
    status: 'refunded',
    amount: '100.00',
    currency: 'VES',
    rate: null,
    reference: 'VTP-BOOKING-1',
    instructions: [],
    provider: 'manual',
    payerReference: 'PAYER-OP-1',
    providerReference: 'BANK-OP-1',
    receivedAmount: '100.00',
    reportedAt: new Date('2026-12-22T10:00:00.000Z'),
    rejectionReason: null,
    expiresAt: null,
    confirmedAt: new Date('2026-12-22T10:05:00.000Z'),
    refundAmount: '90.00',
    refundedAt: new Date('2026-12-22T12:00:00.000Z'),
    refundReference: 'BANK-REFUND-1',
    excessAmount: null,
    excessRefundedAt: null,
    excessRefundReference: null,
    createdAt: new Date('2026-12-22T09:00:00.000Z'),
  } as unknown as PaymentRow;

  it('exposes the main refund date and bank reference only after refund completion', () => {
    expect(toPayment(base)).toMatchObject({
      providerReference: 'BANK-OP-1',
      receivedAmount: '100.00',
      refundAmount: '90.00',
      refundedAt: '2026-12-22T12:00:00.000Z',
      refundReference: 'BANK-REFUND-1',
    });
    expect(
      toPayment({ ...base, status: 'refund_due', refundedAt: null, refundReference: null }),
    ).toMatchObject({
      refundAmount: '90.00',
      refundedAt: null,
      refundReference: null,
    });
  });

  it('exposes excess refund proof only after the excess is returned', () => {
    expect(
      toPayment({
        ...base,
        status: 'confirmed',
        excessAmount: '10.00',
        excessRefundedAt: new Date('2026-12-22T13:00:00.000Z'),
        excessRefundReference: 'BANK-EXCESS-1',
      }),
    ).toMatchObject({
      excessAmount: '10.00',
      excessRefundedAt: '2026-12-22T13:00:00.000Z',
      excessRefundReference: 'BANK-EXCESS-1',
    });
  });
});
