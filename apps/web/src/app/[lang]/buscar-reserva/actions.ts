'use server';

import { localeSegment, type Booking } from '@vtp/shared-types';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { MESSAGES } from '@/i18n/messages';
import type { FormState } from '@/lib/form-state';
import { ApiError, apiRequest } from '@/lib/server/api';
import { formLocale } from '@/lib/server/checkout';
import { isProduction } from '@/lib/server/env';
import { text } from '@/lib/server/form-actions';
import { LOOKUP_COOKIE, LOOKUP_MINUTES } from '@/lib/server/lookup';

/**
 * Checks the code and the ID number and, if they match a booking, keeps them in a short-lived
 * httpOnly cookie (never in the address bar) for the page to show it.
 */
export async function lookupBooking(_state: FormState, form: FormData): Promise<FormState> {
  const locale = formLocale(form);
  const t = MESSAGES[locale].lookup;
  const code = text(form, 'code');
  const documentNumber = text(form, 'documentNumber');
  if (!code || !documentNumber) return { error: t.invalid };
  try {
    await apiRequest<Booking>('/bookings/lookup', {
      method: 'POST',
      body: { code, documentNumber },
      auth: false,
    });
  } catch (error) {
    if (error instanceof ApiError && (error.status === 404 || error.status === 400)) {
      return { error: t.notFound };
    }
    return { error: MESSAGES[locale].checkout.failed };
  }
  (await cookies()).set(LOOKUP_COOKIE, JSON.stringify({ code, documentNumber }), {
    httpOnly: true,
    secure: isProduction,
    sameSite: 'lax',
    path: '/',
    maxAge: LOOKUP_MINUTES * 60,
  });
  redirect(`/${localeSegment(locale)}/buscar-reserva`);
}

/** Forgets the lookup: the next person on this computer starts from the form. */
export async function forgetLookup(_state: FormState, form: FormData): Promise<FormState> {
  const locale = formLocale(form);
  (await cookies()).delete(LOOKUP_COOKIE);
  redirect(`/${localeSegment(locale)}/buscar-reserva`);
}
