import {
  localTime,
  longDate,
  networkClock,
  SHARED_MESSAGES,
  type Booking,
  type BookingPassenger,
  type Locale,
} from '@vtp/shared-types';
import { Clock, MapPin, UserRound } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { fill } from '@/lib/checkout';
import type { Messages } from '@/i18n/messages';
import { maskDocument } from '@/lib/ticket';
import { qrSvg } from '@/lib/qr-svg';
import { OrganizationLogo } from '@/components/organizations/organization-logo';

/**
 * One passenger's boarding pass: where and when, who, the seat, the QR and the PIN, and what the
 * company says about the vehicle. Server-rendered (no script) so it prints and saves as PDF.
 */
export function BoardingPass({
  booking,
  person,
  locale,
  t,
  classLabel,
}: {
  booking: Booking;
  person: BookingPassenger;
  locale: Locale;
  t: Messages['checkout'];
  /** "Convencional", "Ejecutivo"…, already translated. */
  classLabel: string;
}) {
  const { ticket } = person;
  if (!ticket) return null;
  const qr = booking.trip.destinationArrivedAt ? null : qrSvg(ticket.qr);
  const open = booking.trip.headwayMinutes !== null;
  const operator = booking.operator.tradeName ?? booking.operator.legalName;
  const fullName = `${person.firstName} ${person.lastName}`;
  const { driver, vehicle } = booking.trip;
  return (
    <article
      aria-label={fill(t.ticketOf, { name: fullName })}
      className="overflow-hidden rounded-2xl border bg-card shadow-sm break-inside-avoid print:shadow-none"
    >
      <header className="flex flex-wrap items-center justify-between gap-2 bg-navy px-5 py-3 text-white">
        <div className="flex items-center gap-2">
          <OrganizationLogo
            name={operator}
            type={booking.operator.type}
            logoUrl={booking.operator.brandLogoUrl}
            className="h-8 w-8 rounded-md"
          />
          <span className="font-semibold">{operator}</span>
          <span className="text-xs text-white/70">· {classLabel}</span>
        </div>
        {ticket.boardedAt ? (
          <Badge variant="secondary">
            {fill(t.ticketBoarded, { time: networkClock(ticket.boardedAt) })}
          </Badge>
        ) : (
          <Badge className="bg-emerald-600 text-white hover:bg-emerald-600">{t.ticketValid}</Badge>
        )}
      </header>

      <div className="grid gap-5 p-5 sm:grid-cols-[1fr_auto]">
        <div className="flex flex-col gap-4">
          <div className="grid grid-cols-[auto_1fr_auto] items-center gap-x-3 gap-y-1">
            <span className="text-3xl font-bold tabular-nums">
              {localTime(booking.trip.departsAt)}
            </span>
            <span className="flex items-center gap-2" aria-hidden>
              <span className="h-2 w-2 rounded-full bg-primary" />
              <span className="h-px flex-1 border-t border-dashed" />
              <span className="h-2 w-2 rounded-full bg-teal" />
            </span>
            <span className="text-3xl font-bold tabular-nums">
              {open ? '·' : localTime(booking.trip.arrivesAt)}
            </span>
            <span className="flex items-start gap-1 text-sm">
              <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" aria-hidden />
              <span>
                <span className="block text-xs text-muted-foreground">{t.boardAt}</span>
                <span className="font-medium">{booking.from.name}</span>
                <span className="block text-xs text-muted-foreground">{booking.from.city}</span>
              </span>
            </span>
            <span />
            <span className="text-right text-sm">
              <span className="block text-xs text-muted-foreground">{t.arrivesAtStop}</span>
              <span className="font-medium">{booking.to.name}</span>
              <span className="block text-xs text-muted-foreground">{booking.to.city}</span>
            </span>
          </div>
          <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
            <Clock className="h-4 w-4" aria-hidden />
            {longDate(booking.trip.departsAt, locale)}
          </p>
          {open ? (
            <p className="rounded-md bg-muted/60 px-3 py-2 text-xs text-muted-foreground">
              {fill(t.openTicketValid, { minutes: booking.trip.headwayMinutes ?? 0 })}
            </p>
          ) : null}

          <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
            <Item label={t.passengerLabel} icon={<UserRound className="h-3.5 w-3.5" aria-hidden />}>
              {fullName}
            </Item>
            <Item label={t.documentLabel}>
              {maskDocument(person.documentType, person.documentNumber)}
            </Item>
            <Item label={open ? t.ticketLabel : t.seatLabel2}>
              {open ? fill(t.ticketNumber, { n: person.seatNumber }) : person.seatNumber}
            </Item>
            <Item label={t.reservationLabel}>
              <span className="font-mono">{booking.code}</span>
            </Item>
          </dl>

          {booking.pickup ? (
            <p className="text-sm">{fill(t.pickupAt, { reference: booking.pickup.reference })}</p>
          ) : null}
        </div>

        <div className="flex flex-col items-center gap-2 border-t pt-4 sm:border-l sm:border-t-0 sm:pl-5 sm:pt-0">
          {qr ? (
            <svg
              viewBox={`0 0 ${qr.size} ${qr.size}`}
              className="h-44 w-44 rounded-md border bg-white"
              role="img"
              aria-label={fill(t.ticketOf, { name: person.firstName })}
              shapeRendering="crispEdges"
            >
              <path d={qr.path} fill="#000" />
            </svg>
          ) : (
            <p className="text-center text-sm text-muted-foreground">
              Viaje finalizado · boleto de consulta
            </p>
          )}
          {!booking.trip.destinationArrivedAt && ticket.pin ? (
            <p className="flex items-center gap-2 text-sm">
              <span className="text-muted-foreground">PIN</span>
              <span className="rounded-md border bg-muted px-2 py-1 font-mono text-xl font-bold tracking-[0.3em]">
                {ticket.pin}
              </span>
            </p>
          ) : null}
        </div>
      </div>

      <footer className="border-t border-dashed bg-muted/30 px-5 py-3 text-sm">
        {driver || vehicle ? (
          <p>
            {driver ? fill(t.driver, { name: driver.name }) : null}
            {driver?.rating.average ? ` · ★ ${driver.rating.average.toFixed(1)}` : ''}
            {driver && vehicle ? ' · ' : null}
            {vehicle
              ? fill(t.vehicle, {
                  plate: `${vehicle.plate}${vehicle.label ? ` (${vehicle.label})` : ''}`,
                })
              : null}
          </p>
        ) : (
          <p className="text-muted-foreground">{t.crewPending}</p>
        )}
        {vehicle && vehicle.amenities.length > 0 ? (
          <p className="mt-1 text-muted-foreground">
            {fill(t.vehicleAmenities, {
              list: vehicle.amenities
                .map((amenity) => SHARED_MESSAGES[locale].vehicleAmenity[amenity])
                .join(' · '),
            })}
          </p>
        ) : null}
      </footer>
    </article>
  );
}

function Item({
  label,
  icon,
  children,
}: {
  label: string;
  icon?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="flex items-center gap-1 text-xs text-muted-foreground">
        {icon}
        {label}
      </dt>
      <dd className="font-medium">{children}</dd>
    </div>
  );
}
