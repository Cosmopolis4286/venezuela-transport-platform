import { NETWORK_UTC_OFFSET, type TripManifest, type TripSummary } from '@vtp/shared-types';

/** Where a departure stands for whoever follows the day: from what is still to leave to what is over. */
export const TRIP_STATES = ['upcoming', 'enroute', 'arrived', 'cancelled'] as const;
export type TripState = (typeof TRIP_STATES)[number];

export const TRIP_STATE_LABELS: Record<TripState, string> = {
  upcoming: 'Por salir',
  enroute: 'En ruta',
  arrived: 'Llegaron',
  cancelled: 'Canceladas',
};

type Progress = Pick<TripSummary, 'departedAt' | 'arrivedAt' | 'cancellation'>;

export function tripState(trip: Progress): TripState {
  if (trip.cancellation) return 'cancelled';
  if (trip.arrivedAt) return 'arrived';
  if (trip.departedAt) return 'enroute';
  return 'upcoming';
}

/** What a departure that has not left still lacks before it can: its car and its driver. */
export function missingAssignment(
  trip: Progress & Pick<TripSummary, 'vehicle' | 'driver'>,
): ('vehicle' | 'driver')[] {
  if (tripState(trip) !== 'upcoming') return [];
  return [
    ...(trip.vehicle ? [] : (['vehicle'] as const)),
    ...(trip.driver ? [] : (['driver'] as const)),
  ];
}

export const seatsFree = (trip: Pick<TripSummary, 'capacity' | 'soldSeats' | 'heldSeats'>) =>
  Math.max(trip.capacity - trip.soldSeats - trip.heldSeats, 0);

/** Every seat is sold or held (and there is at least one). */
export const isFull = (trip: Pick<TripSummary, 'capacity' | 'soldSeats' | 'heldSeats'>) =>
  trip.capacity > 0 && seatsFree(trip) === 0;

/** `date` moved by `days` calendar days, `YYYY-MM-DD`. */
export function shiftDate(date: string, days: number): string {
  return new Date(Date.parse(`${date}T12:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
}

/** Minutes from `now` to the scheduled departure (negative once the hour has passed). */
export function minutesUntilDeparture(
  trip: Pick<TripSummary, 'serviceDate' | 'departureTime'>,
  now: Date,
): number {
  const scheduled = Date.parse(
    `${trip.serviceDate}T${trip.departureTime.slice(0, 5)}:00${NETWORK_UTC_OFFSET}`,
  );
  return Math.round((scheduled - now.getTime()) / 60_000);
}

function span(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) return `${rest} min`;
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`;
}

/** "Sale en 35 min", "Sale ahora" or, when the hour has passed and nobody marked it, "Debía salir hace 12 min". */
export function departureWhen(minutes: number): string {
  if (minutes >= 1) return `Sale en ${span(minutes)}`;
  if (minutes > -1) return 'Sale ahora';
  return `Debía salir hace ${span(-minutes)}`;
}

/** Lowercase without accents, for searching names the way people type them. */
export function normalizeSearch(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .trim();
}

export type ManifestPassenger = TripManifest['passengers'][number];

/** Who is still to board (paid and not scanned yet: a held booking cannot board) and who already did. */
export const BOARDING_FILTERS = ['pending', 'boarded'] as const;
export type BoardingFilter = (typeof BOARDING_FILTERS)[number];

export const BOARDING_FILTER_LABELS: Record<BoardingFilter | 'all', string> = {
  all: 'Todos',
  pending: 'Faltan por abordar',
  boarded: 'Ya abordaron',
};

/**
 * The passengers that match what was typed (name, document, booking code, seat or pickup place)
 * and the boarding filter, in seat order (`2` before `10`).
 */
export function filterPassengers(
  passengers: ManifestPassenger[],
  { q, show }: { q?: string; show?: BoardingFilter | null },
): ManifestPassenger[] {
  const words = normalizeSearch(q ?? '')
    .split(/\s+/)
    .filter(Boolean);
  const matches = (p: ManifestPassenger) => {
    if (words.length === 0) return true;
    const haystack = normalizeSearch(
      [
        p.firstName,
        p.lastName,
        p.documentNumber,
        `${p.documentType}-${p.documentNumber}`,
        p.bookingCode,
        p.seatNumber,
        p.pickup?.reference ?? '',
      ].join(' '),
    );
    return words.every((word) => haystack.includes(word));
  };
  return passengers
    .filter(
      (p) =>
        matches(p) &&
        (show === 'boarded'
          ? p.boardedAt !== null
          : show === 'pending'
            ? p.boardedAt === null && p.bookingStatus === 'confirmed'
            : true),
    )
    .sort((a, b) => a.seatNumber.localeCompare(b.seatNumber, 'es', { numeric: true }));
}
