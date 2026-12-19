import {
  IDENTITY_DOCUMENT_TYPES,
  type IdentityDocumentType,
  type LayoutSeat,
  type PassengerInput,
  type TripAvailability,
} from '@vtp/shared-types';

/** Seat map of a departure; schedules without a map get numbered seats, four per row. */
export interface SeatGrid {
  decks: number;
  rows: number;
  columns: number;
  seats: LayoutSeat[];
}

const PLAIN_COLUMNS = 4;

export function seatGrid(trip: Pick<TripAvailability, 'layout' | 'capacity'>): SeatGrid {
  if (trip.layout) return trip.layout;
  return {
    decks: 1,
    rows: Math.ceil(trip.capacity / PLAIN_COLUMNS),
    columns: PLAIN_COLUMNS,
    seats: Array.from({ length: trip.capacity }, (_, i) => ({
      number: String(i + 1),
      deck: 0,
      row: Math.floor(i / PLAIN_COLUMNS),
      column: i % PLAIN_COLUMNS,
    })),
  };
}

const documentType = (value: string): IdentityDocumentType =>
  (IDENTITY_DOCUMENT_TYPES as readonly string[]).includes(value)
    ? (value as IdentityDocumentType)
    : 'V';

/**
 * The passengers of the checkout form. Each field repeats once per passenger, in the same order
 * as the chosen seats (`seat`); an open ticket (frequency service) has no seats, so the people
 * alone say how many tickets are bought.
 */
export function parsePassengers(form: FormData): PassengerInput[] {
  const values = (name: string) => form.getAll(name).map((value) => String(value).trim());
  const seats = values('seat');
  const firstNames = values('firstName');
  const lastNames = values('lastName');
  const types = values('documentType');
  const numbers = values('documentNumber');
  return firstNames.map((firstName, index) => ({
    ...(seats[index] ? { seatNumber: seats[index] } : {}),
    firstName,
    lastName: lastNames[index] ?? '',
    documentType: documentType(types[index] ?? 'V'),
    documentNumber: numbers[index] ?? '',
  }));
}

/** Replaces `{name}` placeholders: client components cannot receive message functions. */
export function fill(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) =>
    key in values ? String(values[key]) : match,
  );
}
