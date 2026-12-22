import { Badge, Body, Card, Subheading } from '@vtp/mobile-core';
import { longDate, localTime, type Booking, type Locale } from '@vtp/shared-types';
import { View } from 'react-native';

const copy: Record<Locale, {
  title: string; created: string; recorded: string; departure: string; arrival: string;
  boarding: (seat: string) => string; boarded: string; pending: string;
  scheduled: string; expected: string; note: string; delay: string; delayBadge: string;
  delayDetail: (minutes: number, reason: string | null) => string;
}> = {
  es: {
    title: 'Tu viaje, paso a paso', created: 'Reserva creada', recorded: 'Registrada',
    departure: 'Salida programada', arrival: 'Llegada prevista',
    boarding: (seat) => `Abordaje · ${seat}`, boarded: 'Validado',
    pending: 'Pendiente', scheduled: 'Programada', expected: 'Prevista',
    note: 'La salida y la llegada son horarios previstos. El aviso de demora no implica que la hora de llegada ya haya sido recalculada.',
    delay: 'Demora anunciada', delayBadge: 'Demora',
    delayDetail: (minutes, reason) => `+${minutes} min${reason ? ` · ${reason}` : ''}`,
  },
  en: {
    title: 'Your trip, step by step', created: 'Booking created', recorded: 'Recorded',
    departure: 'Scheduled departure', arrival: 'Expected arrival',
    boarding: (seat) => `Boarding · ${seat}`, boarded: 'Validated',
    pending: 'Pending', scheduled: 'Scheduled', expected: 'Expected',
    note: 'Departure and arrival are scheduled times. A delay notice does not mean the arrival time has been recalculated.',
    delay: 'Announced delay', delayBadge: 'Delayed',
    delayDetail: (minutes, reason) => `+${minutes} min${reason ? ` · ${reason}` : ''}`,
  },
  'pt-BR': {
    title: 'Sua viagem, passo a passo', created: 'Reserva criada', recorded: 'Registrada',
    departure: 'Saída programada', arrival: 'Chegada prevista',
    boarding: (seat) => `Embarque · ${seat}`, boarded: 'Validado',
    pending: 'Pendente', scheduled: 'Programada', expected: 'Prevista',
    note: 'A saída e a chegada são horários previstos. O aviso de atraso não significa que o horário de chegada já foi recalculado.',
    delay: 'Atraso anunciado', delayBadge: 'Atraso',
    delayDetail: (minutes, reason) => `+${minutes} min${reason ? ` · ${reason}` : ''}`,
  },
};

function Event({
  title,
  date,
  status,
  tone,
}: {
  title: string;
  date: string;
  status: string;
  tone: 'success' | 'info' | 'warning';
}) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
      <View style={{ flex: 1, gap: 2 }}>
        <Body>{title}</Body>
        <Body muted>{date}</Body>
      </View>
      <Badge label={status} tone={tone} />
    </View>
  );
}

/** A passenger-facing timeline; scheduled times are never presented as actual trip events. */
export function BookingTimeline({
  booking,
  locale,
}: {
  booking: Booking;
  locale: Locale;
}) {
  const t = copy[locale];
  const format = (iso: string) => `${longDate(iso, locale)} · ${localTime(iso)}`;
  return (
    <Card>
      <Subheading>{t.title}</Subheading>
      <View style={{ gap: 14 }}>
        <Event
          title={t.created}
          date={format(booking.createdAt)}
          status={t.recorded}
          tone="success"
        />
        {booking.passengers.map((passenger) => (
          <Event
            key={passenger.seatNumber}
            title={t.boarding(passenger.seatNumber)}
            date={passenger.ticket?.boardedAt ? format(passenger.ticket.boardedAt) : t.pending}
            status={passenger.ticket?.boardedAt ? t.boarded : t.pending}
            tone={passenger.ticket?.boardedAt ? 'success' : 'warning'}
          />
        ))}
        {booking.trip.delay ? (
          <Event
            title={t.delay}
            date={`${t.delayDetail(booking.trip.delay.minutes, booking.trip.delay.reason)} · ${format(booking.trip.delay.at)}`}
            status={t.delayBadge}
            tone="warning"
          />
        ) : null}
        <Event
          title={t.departure}
          date={format(booking.trip.departsAt)}
          status={t.scheduled}
          tone="info"
        />
        <Event
          title={t.arrival}
          date={format(booking.trip.arrivesAt)}
          status={t.expected}
          tone="info"
        />
      </View>
      <Body muted>{t.note}</Body>
    </Card>
  );
}
