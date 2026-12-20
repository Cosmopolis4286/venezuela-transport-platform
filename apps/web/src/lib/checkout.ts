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

// --- Validation --------------------------------------------------------------------------------
// The checkout form checks as people type (inline messages) and the Server Action checks again.
// The API accepts more (names 1–80 characters, documents 4–20); these are the stricter rules a
// real passenger meets, to catch typos before a seat is held.

export type PassengerErrorCode =
  'nameShort' | 'nameInvalid' | 'documentVe' | 'documentPassport' | 'documentDuplicate';

export interface PassengerErrors {
  firstName?: PassengerErrorCode;
  lastName?: PassengerErrorCode;
  documentNumber?: PassengerErrorCode;
}

const NAME = /^\p{L}[\p{L}\p{M}' .-]*$/u;

/** What may be typed in a name: letters, accents, spaces, apostrophe, dot and hyphen. */
export function cleanName(value: string): string {
  return value.replace(/[^\p{L}\p{M}' .-]/gu, '').slice(0, 80);
}

/** Final shape of a name: trimmed, single spaces. */
export function tidyName(value: string): string {
  return cleanName(value).replace(/\s+/g, ' ').trim();
}

/** Cédulas (V, E) are digits only; passports are letters and digits in capitals. */
export function cleanDocument(type: IdentityDocumentType, value: string): string {
  return type === 'P'
    ? value
        .replace(/[^A-Za-z0-9]/g, '')
        .toUpperCase()
        .slice(0, 15)
    : value.replace(/\D/g, '').slice(0, 9);
}

function nameError(value: string): PassengerErrorCode | undefined {
  const name = value.trim();
  if (name.length < 2) return 'nameShort';
  return NAME.test(name) ? undefined : 'nameInvalid';
}

function documentError(type: IdentityDocumentType, value: string): PassengerErrorCode | undefined {
  if (type === 'P')
    return /^[A-Z0-9]{5,15}$/.test(cleanDocument(type, value)) ? undefined : 'documentPassport';
  return /^\d{5,9}$/.test(value.trim()) ? undefined : 'documentVe';
}

/** Errors per passenger, in the same order as `people`; the same document twice is flagged on the later one. */
export function validatePassengers(
  people: Pick<PassengerInput, 'firstName' | 'lastName' | 'documentType' | 'documentNumber'>[],
): PassengerErrors[] {
  const seen = new Set<string>();
  return people.map((person) => {
    const errors: PassengerErrors = {};
    const first = nameError(person.firstName);
    const last = nameError(person.lastName);
    if (first) errors.firstName = first;
    if (last) errors.lastName = last;
    const document = documentError(person.documentType, person.documentNumber);
    if (document) errors.documentNumber = document;
    else {
      const key = `${person.documentType === 'P' ? 'P' : 'C'}:${cleanDocument(person.documentType, person.documentNumber)}`;
      if (seen.has(key)) errors.documentNumber = 'documentDuplicate';
      seen.add(key);
    }
    return errors;
  });
}

/** True when nobody has an error. */
export const allValid = (errors: PassengerErrors[]): boolean =>
  errors.every((entry) => Object.keys(entry).length === 0);

/** What may be typed in a phone field. */
export const cleanPhone = (value: string): string =>
  value.replace(/[^\d+\s().-]/g, '').slice(0, 20);

/**
 * Empty is fine (it is optional). Otherwise a Venezuelan mobile (0412-1234567, +58 412 1234567) or
 * an international number with its `+` (tourists); landlines and short codes do not receive notices.
 */
export function phoneError(value: string): boolean {
  const digits = value.replace(/\D/g, '');
  if (!digits) return false;
  if (/^(58)?0?4(12|14|16|24|26)\d{7}$/.test(digits)) return false;
  return !(value.trim().startsWith('+') && digits.length >= 8 && digits.length <= 15);
}

// --- Seats together ----------------------------------------------------------------------------

/**
 * Seats for `count` people who travel together: the first run of free seats side by side (same
 * deck and row, no aisle between), scanning from the front. When no row has that many, the free
 * seats closest to the front, so the person still gets a suggestion to adjust by hand.
 * `together` tells which of the two it was.
 */
export function suggestSeats(
  grid: SeatGrid,
  taken: readonly string[],
  count: number,
): { seats: string[]; together: boolean } {
  const takenSet = new Set(taken);
  const free = grid.seats
    .filter((seat) => !takenSet.has(seat.number))
    .sort((a, b) => a.deck - b.deck || a.row - b.row || a.column - b.column);
  if (count <= 0 || free.length === 0) return { seats: [], together: false };
  if (count > 1) {
    let run: LayoutSeat[] = [];
    for (const seat of free) {
      const last = run[run.length - 1];
      const adjacent =
        last && last.deck === seat.deck && last.row === seat.row && seat.column === last.column + 1;
      run = adjacent ? [...run, seat] : [seat];
      if (run.length === count) return { seats: run.map((s) => s.number), together: true };
    }
  }
  const seats = free.slice(0, count).map((s) => s.number);
  return { seats, together: count === 1 };
}

// --- Saved travelers ---------------------------------------------------------------------------

/** A person remembered in this browser (only when the buyer asked for it). */
export interface SavedTraveler {
  firstName: string;
  lastName: string;
  documentType: IdentityDocumentType;
  documentNumber: string;
}

const MAX_SAVED = 6;

/** Adds `people` to the saved list: newest first, one per document, at most six. */
export function mergeSaved(saved: SavedTraveler[], people: SavedTraveler[]): SavedTraveler[] {
  const key = (p: SavedTraveler) => `${p.documentType === 'P' ? 'P' : 'C'}:${p.documentNumber}`;
  const seen = new Set<string>();
  return [...people, ...saved]
    .filter((p) => {
      if (seen.has(key(p))) return false;
      seen.add(key(p));
      return true;
    })
    .slice(0, MAX_SAVED);
}

/** Reads what the browser stored, ignoring anything that does not look like a traveler. */
export function parseSaved(raw: string | null): SavedTraveler[] {
  if (!raw) return [];
  try {
    const list: unknown = JSON.parse(raw);
    if (!Array.isArray(list)) return [];
    return list
      .filter(
        (p): p is SavedTraveler =>
          typeof p === 'object' &&
          p !== null &&
          typeof p.firstName === 'string' &&
          typeof p.lastName === 'string' &&
          typeof p.documentNumber === 'string' &&
          (IDENTITY_DOCUMENT_TYPES as readonly string[]).includes(p.documentType),
      )
      .slice(0, MAX_SAVED);
  } catch {
    return [];
  }
}
