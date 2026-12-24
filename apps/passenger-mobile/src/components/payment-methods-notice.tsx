import { Banner, useApi } from '@vtp/mobile-core';
import type { AvailablePaymentMethods, TripAvailability } from '@vtp/shared-types';
import { useT } from '@/i18n/use-t';

/**
 * Before the passenger picks seats: what the line accepts online (ADR-229). It only informs: the
 * app can still reserve to pay in cash on boarding, so nothing is blocked here. Nothing is shown
 * while loading, when the question fails (the payment step still checks) or when the trip cannot
 * be booked anyway.
 */
export function PaymentMethodsNotice({ trip }: { trip: TripAvailability }) {
  const { t, shared } = useT();
  const ask = trip.fare && trip.bookable && !trip.serviceNotice;
  const query = ask
    ? `/payments/available-methods?${new URLSearchParams({
        organizationId: trip.operator.id,
        currency: trip.fare!.currency,
      })}`
    : null;
  const { data } = useApi<AvailablePaymentMethods>(query, { auth: false });
  if (!data) return null;
  if (data.methods.length === 0) return <Banner tone="warning">{t.trip.noOnlinePayment}</Banner>;
  return (
    <Banner tone="info">
      {t.trip.payWithList(data.methods.map((method) => shared.paymentMethod[method]).join(', '))}
    </Banner>
  );
}
