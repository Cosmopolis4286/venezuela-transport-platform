'use server';

import { localeSegment } from '@vtp/shared-types';
import { redirect } from 'next/navigation';
import type { FormState } from '@/lib/form-state';
import { MESSAGES } from '@/i18n/messages';
import { checkoutFailure, ensureBuyerSession, formLocale } from '@/lib/server/checkout';
import { createStretchRide, stretchWhenValid } from '@/lib/server/taxi-requests';

/**
 * Asks for a taxi or motorcycle by stretch without an account (ADR-034's guest, as when buying a
 * ticket): the guest session is created once the Terms are accepted, and the ride is followed on
 * the portal's ride page with that same session. The API checks everything again.
 */
export async function requestStretchAsGuest(_: FormState, form: FormData): Promise<FormState> {
  const locale = formLocale(form);
  const t = MESSAGES[locale].taxiStretch;
  if (!stretchWhenValid(form)) return { error: t.needDay };
  let rideId: string;
  try {
    if (!(await ensureBuyerSession(form.get('acceptTerms') === 'on'))) {
      return { error: t.termsRequired };
    }
    rideId = (await createStretchRide(form)).id;
  } catch (error) {
    return checkoutFailure(error, locale, { failed: t.failed, expired: t.expired });
  }
  redirect(`/${localeSegment(locale)}/taxi/viaje/${rideId}?new=1`);
}
