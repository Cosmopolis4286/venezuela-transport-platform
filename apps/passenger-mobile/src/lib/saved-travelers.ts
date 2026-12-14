import { IDENTITY_DOCUMENT_TYPES, type PassengerInput } from '@vtp/shared-types';

/** A person the passenger has travelled with: kept on the phone only, to not type them again. */
export interface SavedTraveler {
  firstName: string;
  lastName: string;
  documentType: PassengerInput['documentType'];
  documentNumber: string;
}

export const MAX_SAVED_TRAVELERS = 6;

const sameDocument = (a: SavedTraveler, b: SavedTraveler) =>
  a.documentType === b.documentType &&
  a.documentNumber.trim().toUpperCase() === b.documentNumber.trim().toUpperCase();

/** Puts the people first (once per document), keeping the most recent `MAX_SAVED_TRAVELERS`. */
export function rememberTravelers(list: SavedTraveler[], people: SavedTraveler[]): SavedTraveler[] {
  let next = list;
  for (const person of people) {
    const clean: SavedTraveler = {
      firstName: person.firstName.trim(),
      lastName: person.lastName.trim(),
      documentType: person.documentType,
      documentNumber: person.documentNumber.trim().toUpperCase(),
    };
    if (!clean.firstName || !clean.lastName || clean.documentNumber.length < 4) continue;
    next = [clean, ...next.filter((p) => !sameDocument(p, clean))];
  }
  return next.slice(0, MAX_SAVED_TRAVELERS);
}

/** Saved people not already written in the form (by document), in the order they were saved. */
export function travelersToOffer(
  saved: SavedTraveler[],
  inForm: Pick<SavedTraveler, 'documentType' | 'documentNumber'>[],
): SavedTraveler[] {
  return saved.filter(
    (s) =>
      !inForm.some(
        (f) =>
          f.documentType === s.documentType &&
          f.documentNumber.trim().toUpperCase() === s.documentNumber,
      ),
  );
}

/** Reads what a file held, ignoring anything that is not a list of people. */
export function parseSavedTravelers(text: string | null): SavedTraveler[] {
  if (!text) return [];
  try {
    const data: unknown = JSON.parse(text);
    if (!Array.isArray(data)) return [];
    return data
      .filter((p): p is SavedTraveler => {
        const person = p as Partial<SavedTraveler> | null;
        return Boolean(
          person &&
          typeof person.firstName === 'string' &&
          typeof person.lastName === 'string' &&
          typeof person.documentNumber === 'string' &&
          person.documentType &&
          (IDENTITY_DOCUMENT_TYPES as readonly string[]).includes(person.documentType),
        );
      })
      .slice(0, MAX_SAVED_TRAVELERS);
  } catch {
    return [];
  }
}
