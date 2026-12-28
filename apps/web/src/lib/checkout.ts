import {
  IDENTITY_DOCUMENT_TYPES,
  type IdentityDocumentType,
  type PassengerInput,
} from '@vtp/shared-types';

export {
  allValid,
  cleanDocument,
  cleanName,
  cleanPhone,
  effectiveBody,
  phoneError,
  seatGrid,
  suggestSeats,
  tidyName,
  validatePassengers,
  type PassengerErrorCode,
  type PassengerErrors,
  type SeatGrid,
} from '@vtp/shared-types';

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
  // Always one per person (empty for an adult), so the lists line up (ADR-247).
  const births = values('birthDate');
  return firstNames.map((firstName, index) => ({
    ...(seats[index] ? { seatNumber: seats[index] } : {}),
    firstName,
    lastName: lastNames[index] ?? '',
    documentType: documentType(types[index] ?? 'V'),
    documentNumber: numbers[index] ?? '',
    ...(births[index] ? { birthDate: births[index] } : {}),
  }));
}

/** Replaces `{name}` placeholders: client components cannot receive message functions. */
export function fill(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) =>
    key in values ? String(values[key]) : match,
  );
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
