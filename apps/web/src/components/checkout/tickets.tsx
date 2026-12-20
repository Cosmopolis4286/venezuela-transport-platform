import type { Booking } from '@vtp/shared-types';
import { PrintButton } from '@/components/checkout/copy-button';
import type { Messages } from '@/i18n/messages';
import { fill } from '@/lib/checkout';
import { qrSvg } from '@/lib/qr-svg';

/** The QR (and PIN) of each passenger of a paid booking. */
export function Tickets({ booking, t }: { booking: Booking; t: Messages['checkout'] }) {
  const { driver, vehicle } = booking.trip;
  return (
    <div className="flex flex-col gap-4">
      <p className="text-muted-foreground">{t.confirmedHint}</p>
      <div className="flex flex-wrap items-center gap-3">
        <PrintButton label={t.printTicket} />
        <p className="text-sm text-muted-foreground print:hidden">{t.ticketTip}</p>
      </div>
      {driver || vehicle ? (
        <p className="text-sm">
          {driver ? fill(t.driver, { name: driver.name }) : null}
          {driver && vehicle ? ' · ' : null}
          {vehicle ? fill(t.vehicle, { plate: vehicle.plate }) : null}
        </p>
      ) : null}
      <div className="grid gap-4 sm:grid-cols-2">
        {booking.passengers.map((person) => {
          if (!person.ticket) return null;
          const qr = qrSvg(person.ticket.qr);
          return (
            <div
              key={person.seatNumber}
              className="flex flex-col items-center gap-2 rounded-lg border p-4"
            >
              <p className="font-medium">
                {fill(t.ticketOf, { name: `${person.firstName} ${person.lastName}` })}
              </p>
              <svg
                viewBox={`0 0 ${qr.size} ${qr.size}`}
                className="h-48 w-48 bg-white"
                role="img"
                aria-label={t.ticketOf.replace('{name}', person.firstName)}
                shapeRendering="crispEdges"
              >
                <path d={qr.path} fill="#000" />
              </svg>
              <p className="text-sm text-muted-foreground">
                {fill(t.seatOf, { seat: person.seatNumber })}
                {person.ticket.pin ? ` · ${fill(t.pin, { pin: person.ticket.pin })}` : ''}
              </p>
            </div>
          );
        })}
      </div>
    </div>
  );
}
