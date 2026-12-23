import { Banner, Body, Card, useApi } from '@vtp/mobile-core';
import {
  formatPaymentAmount,
  localTime,
  longDate,
  type Booking,
  type ConnectionAlternatives,
} from '@vtp/shared-types';
import { useT } from '@/i18n/use-t';

/**
 * A journey with a change whose first leg is late (ADR-201): says the change may fail and lists
 * other departures to finish the trip. Nothing is charged or refunded.
 */
export function ConnectionWarning({ booking }: { booking: Booking }) {
  const { t, locale } = useT();
  const connection = booking.connection;
  const options = useApi<ConnectionAlternatives>(
    connection?.atRisk ? `/me/bookings/${booking.id}/connection-alternatives` : null,
  );
  if (!connection?.atRisk) return null;
  const arrival = `${longDate(connection.expectedArrival, locale)}, ${localTime(connection.expectedArrival)}`;
  return (
    <>
      <Banner tone="warning">
        {t.booking.connectionAtRisk(connection.fromBooking.routeName, arrival)}
      </Banner>
      {options.data ? (
        <Card>
          <Body>
            {options.data.departures.length
              ? t.booking.connectionOptions
              : t.booking.connectionNone}
          </Body>
          {options.data.departures.map((d) => (
            <Body key={`${d.scheduleId}:${d.serviceDate}`}>
              {longDate(d.departsAt, locale)}, {localTime(d.departsAt)} ·{' '}
              {d.operator.tradeName ?? d.operator.legalName}
              {d.fare ? ` · ${formatPaymentAmount(d.fare.amount, d.fare.currency)}` : ''}
            </Body>
          ))}
        </Card>
      ) : null}
    </>
  );
}
