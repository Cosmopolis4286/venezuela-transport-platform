import type { Booking, Locale, VesRate, sharedMessages } from '@vtp/shared-types';
import { BoardingPass } from '@/components/checkout/boarding-pass';
import { TicketDetails, TicketInfo } from '@/components/checkout/ticket-info';
import type { Messages } from '@/i18n/messages';

/** A paid booking's tickets: notices, one boarding pass per passenger, and the details below. */
export function TicketSet({
  booking,
  rate,
  locale,
  t,
  shared,
}: {
  booking: Booking;
  rate: VesRate | null;
  locale: Locale;
  t: Messages['checkout'];
  shared: ReturnType<typeof sharedMessages>;
}) {
  return (
    <div className="flex flex-col gap-5">
      <p className="text-muted-foreground">{t.confirmedHint}</p>
      <TicketInfo booking={booking} t={t} locale={locale} />
      <div className="flex flex-col gap-4">
        {booking.passengers.map((person) => (
          <BoardingPass
            key={person.seatNumber}
            booking={booking}
            person={person}
            locale={locale}
            t={t}
            classLabel={shared.serviceClass[booking.trip.serviceClass]}
          />
        ))}
      </div>
      <TicketDetails booking={booking} rate={rate} locale={locale} t={t} shared={shared} />
    </div>
  );
}
