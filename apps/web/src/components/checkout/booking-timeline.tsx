import { longDate, localTime, toNetworkIso, type Booking, type Locale } from '@vtp/shared-types';
import { CheckCircle2, Circle, Clock3, Flag, MapPin } from 'lucide-react';

const copy: Record<
  Locale,
  {
    title: string;
    created: string;
    registered: string;
    boarded: (seat: string) => string;
    departure: string;
    scheduledDeparture: string;
    actualDeparture: string;
    arrival: string;
    expectedArrival: string;
    actualArrival: string;
    pending: string;
    note: string;
  }
> = {
  es: {
    title: 'Seguimiento de tu viaje',
    created: 'Reserva creada',
    registered: 'Registrada',
    boarded: (seat) => `Abordaje · asiento ${seat}`,
    departure: 'Salida',
    scheduledDeparture: 'Horario programado',
    actualDeparture: 'Salida registrada',
    arrival: 'Llegada',
    expectedArrival: 'Llegada prevista',
    actualArrival: 'Llegada registrada',
    pending: 'Pendiente de registrar',
    note:
      'Los horarios programados son estimaciones. ' +
      'Los eventos reales aparecen cuando el conductor o el operador los registra.',
  },
  en: {
    title: 'Your trip progress',
    created: 'Booking created',
    registered: 'Recorded',
    boarded: (seat) => `Boarding · seat ${seat}`,
    departure: 'Departure',
    scheduledDeparture: 'Scheduled time',
    actualDeparture: 'Departure recorded',
    arrival: 'Arrival',
    expectedArrival: 'Expected arrival',
    actualArrival: 'Arrival recorded',
    pending: 'Not recorded yet',
    note:
      'Scheduled times are estimates. ' +
      'Actual events appear when the driver or operator records them.',
  },
  'pt-BR': {
    title: 'Acompanhe sua viagem',
    created: 'Reserva criada',
    registered: 'Registrada',
    boarded: (seat) => `Embarque · assento ${seat}`,
    departure: 'Saída',
    scheduledDeparture: 'Horário programado',
    actualDeparture: 'Saída registrada',
    arrival: 'Chegada',
    expectedArrival: 'Chegada prevista',
    actualArrival: 'Chegada registrada',
    pending: 'Ainda não registrada',
    note:
      'Os horários programados são estimativas. ' +
      'Os eventos reais aparecem quando o motorista ou operador os registra.',
  },
};

/** Event instants come in UTC (`…Z`); the page shows Venezuelan time, like the departure. */
function format(instant: string, locale: Locale) {
  const iso = toNetworkIso(instant);
  return `${longDate(iso, locale)} · ${localTime(iso)}`;
}

export function BookingTimeline({ booking, locale }: { booking: Booking; locale: Locale }) {
  const t = copy[locale];
  const events = [
    {
      key: 'created',
      title: t.created,
      detail: format(booking.createdAt, locale),
      state: 'done' as const,
      icon: CheckCircle2,
    },
    ...booking.passengers.map((passenger) => ({
      key: `boarding-${passenger.seatNumber}`,
      title: t.boarded(passenger.seatNumber),
      detail: passenger.ticket?.boardedAt ? format(passenger.ticket.boardedAt, locale) : t.pending,
      state: passenger.ticket?.boardedAt ? ('done' as const) : ('pending' as const),
      icon: MapPin,
    })),
    {
      key: 'departure',
      title: t.departure,
      detail: booking.trip.departedAt
        ? `${t.actualDeparture} · ${format(booking.trip.departedAt, locale)}`
        : `${t.scheduledDeparture} · ${format(booking.trip.departsAt, locale)}`,
      state: booking.trip.departedAt ? ('done' as const) : ('scheduled' as const),
      icon: Clock3,
    },
    {
      key: 'arrival',
      title: t.arrival,
      detail: booking.trip.destinationArrivedAt
        ? `${t.actualArrival} · ${format(booking.trip.destinationArrivedAt, locale)}`
        : `${t.expectedArrival} · ${format(booking.trip.arrivesAt, locale)}`,
      state: booking.trip.destinationArrivedAt ? ('done' as const) : ('scheduled' as const),
      icon: Flag,
    },
  ];

  return (
    <section aria-labelledby="booking-timeline-title" className="rounded-xl border p-4 sm:p-5">
      <h2 id="booking-timeline-title" className="mb-4 text-lg font-semibold">
        {t.title}
      </h2>
      <ol className="flex flex-col gap-4">
        {events.map((event) => {
          const Icon = event.icon;
          return (
            <li key={event.key} className="flex items-start gap-3">
              <span
                className={event.state === 'done' ? 'text-emerald-600' : 'text-muted-foreground'}
              >
                {event.state === 'pending' ? (
                  <Circle className="mt-0.5 h-4 w-4" aria-hidden />
                ) : (
                  <Icon className="mt-0.5 h-4 w-4" aria-hidden />
                )}
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium">{event.title}</p>
                <p className="text-sm text-muted-foreground">{event.detail}</p>
              </div>
            </li>
          );
        })}
      </ol>
      <p className="mt-4 text-xs text-muted-foreground">{t.note}</p>
    </section>
  );
}
