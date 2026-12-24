'use server';

import {
  localeSegment,
  parseLookupCode,
  parseLookupDocument,
  type Booking,
} from '@vtp/shared-types';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { MESSAGES } from '@/i18n/messages';
import type { FormState } from '@/lib/form-state';
import { ApiError, apiRequest } from '@/lib/server/api';
import { formLocale } from '@/lib/server/checkout';
import { text } from '@/lib/server/form-actions';
import { LOOKUP_COOKIE, LOOKUP_COOKIE_OPTIONS, lookupCookieValue } from '@/lib/server/lookup';

/**
 * Checks the code and the ID number and, if they match a booking, keeps them in a short-lived
 * httpOnly cookie (never in the address bar) for the page to show it. Malformed input is rejected
 * here, without asking the API (which also limits attempts per address).
 */
export async function lookupBooking(_state: FormState, form: FormData): Promise<FormState> {
  const locale = formLocale(form);
  const t = MESSAGES[locale].lookup;
  const code = parseLookupCode(text(form, 'code'));
  const documentNumber = parseLookupDocument(text(form, 'documentNumber'));
  if (!code || !documentNumber) {
    return {
      error: t.invalid,
      fieldErrors: {
        ...(code ? {} : { code: t.codeInvalid }),
        ...(documentNumber ? {} : { documentNumber: t.documentInvalid }),
      },
    };
  }
  try {
    await apiRequest<Booking>('/bookings/lookup', {
      method: 'POST',
      body: { code, documentNumber },
      auth: false,
    });
  } catch (error) {
    if (error instanceof ApiError) {
      if (error.status === 404 || error.status === 400) return { error: t.notFound };
      if (error.status === 429) return { error: t.tooMany };
    }
    return { error: t.unavailable };
  }
  (await cookies()).set(LOOKUP_COOKIE, lookupCookieValue(code, documentNumber), {
    ...LOOKUP_COOKIE_OPTIONS,
  });
  redirect(`/${localeSegment(locale)}/buscar-reserva`);
}

/** Forgets the lookup: the next person on this computer starts from the form. */
export async function forgetLookup(_state: FormState, form: FormData): Promise<FormState> {
  const locale = formLocale(form);
  (await cookies()).delete(LOOKUP_COOKIE);
  redirect(`/${localeSegment(locale)}/buscar-reserva`);
}
