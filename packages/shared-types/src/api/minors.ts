import { DEFAULT_LOCALE, type Locale } from '../i18n/locales.js';
import { ageOn } from './onboarding.js';

/**
 * Minors travelling by bus (ADR-247). Accounts are for adults (Terms 2.2), so a minor is always a
 * passenger of a booking an adult made. The passenger says their birth date only when they are
 * under age; a passenger with none is taken as an adult. The rule is a platform policy while the
 * lawyer settles what the LOPNNA asks for national trips (docs/legal/README.md, point 7): change
 * the two ages here, not in the code that uses them.
 */
export const MINOR_AGE = 18;
/** Below this age a minor never travels without an adult in the same booking. */
export const MINOR_ALONE_MIN_AGE = 12;

/** A birth date this far back is a typo; one in the future too. */
export const MINOR_BIRTH_MAX_YEARS = 18;

export type MinorsProblem =
  /** A child under `MINOR_ALONE_MIN_AGE` with no adult in the booking. */
  | 'MINOR_TOO_YOUNG_ALONE'
  /** A minor of 12 to 17 with no adult in the booking and no authorization declared. */
  | 'MINOR_NEEDS_AUTHORIZATION';

/** The age of a passenger on `on`, or null when they gave no birth date (an adult). */
export function passengerAge(birthDate: string | null | undefined, on: Date): number | null {
  return birthDate ? ageOn(birthDate, on) : null;
}

export const isMinorAge = (age: number | null): boolean => age !== null && age < MINOR_AGE;

/**
 * What stops these passengers from travelling, or null. `authorized`: the buyer declared they are
 * the minor's representative and authorize the trip (an adult in the booking is not needed then
 * for 12 to 17; for under 12 it always is).
 */
export function minorsProblem(
  passengers: ReadonlyArray<{ birthDate?: string | null }>,
  on: Date,
  authorized: boolean,
): MinorsProblem | null {
  const ages = passengers.map((p) => passengerAge(p.birthDate, on));
  const minors = ages.filter(isMinorAge) as number[];
  if (minors.length === 0) return null;
  const adultPresent = ages.some((age) => !isMinorAge(age));
  if (adultPresent) return null;
  if (minors.some((age) => age < MINOR_ALONE_MIN_AGE)) return 'MINOR_TOO_YOUNG_ALONE';
  return authorized ? null : 'MINOR_NEEDS_AUTHORIZATION';
}

/**
 * What the driver is told at boarding about a minor (ADR-247; staff apps are in Spanish).
 * `authorized`: the buyer declared they are the representative and the minor has no adult in the
 * booking, so the driver asks for the written authorization and the minor's document.
 */
const MINOR_NOTICES: Record<Locale, { authorized: string; withAdult: string }> = {
  es: {
    authorized:
      'Menor de edad que viaja sin adulto en la reserva: pide su documento y la autorización escrita de su representante.',
    withAdult: 'Menor de edad: debe viajar con el adulto de su reserva.',
  },
  en: {
    authorized:
      'Minor travelling without an adult on the booking: ask for their document and the written authorization of their guardian.',
    withAdult: 'Minor: must travel with the adult on their booking.',
  },
  'pt-BR': {
    authorized:
      'Menor de idade viajando sem adulto na reserva: peça o documento e a autorização escrita do responsável.',
    withAdult: 'Menor de idade: deve viajar com o adulto da sua reserva.',
  },
};

export function minorBoardingNotice(authorized: boolean, locale: Locale = DEFAULT_LOCALE): string {
  const t = MINOR_NOTICES[locale];
  return authorized ? t.authorized : t.withAdult;
}
