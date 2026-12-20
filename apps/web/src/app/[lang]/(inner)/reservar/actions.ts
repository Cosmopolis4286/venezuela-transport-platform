'use server';

import { localeSegment, type Booking, type CreateBookingRequest } from '@vtp/shared-types';
import { redirect } from 'next/navigation';
import { MESSAGES } from '@/i18n/messages';
import { allValid, parsePassengers, phoneError, validatePassengers } from '@/lib/checkout';
import type { FormState } from '@/lib/form-state';
import { apiRequest } from '@/lib/server/api';
import { checkoutFailure, ensureBuyerSession, formLocale } from '@/lib/server/checkout';
import { text } from '@/lib/server/form-actions';

/**
 * Holds the seats: buys as the browser's own session, or as a guest the first time (ADR-034, once
 * the Terms are accepted), then goes to the payment page. The API checks everything again.
 */
export async function reserveSeats(_state: FormState, form: FormData): Promise<FormState> {
  const locale = formLocale(form);
  const t = MESSAGES[locale].checkout;
  const passengers = parsePassengers(form);
  if (passengers.length === 0) return { error: t.noSeats };
  // The form checks as people type; this is the same check for anything that skips the form.
  if (!allValid(validatePassengers(passengers)) || phoneError(text(form, 'contactPhone'))) {
    return { error: t.fixErrors };
  }
  const request: CreateBookingRequest = {
    scheduleId: text(form, 'scheduleId'),
    serviceDate: text(form, 'serviceDate'),
    fromStopId: text(form, 'fromStopId'),
    toStopId: text(form, 'toStopId'),
    passengers,
    ...(text(form, 'contactPhone') ? { contactPhone: text(form, 'contactPhone') } : {}),
  };
  let booking: Booking;
  try {
    if (!(await ensureBuyerSession(form.get('acceptTerms') === 'on'))) {
      return { error: t.acceptRequired };
    }
    booking = await apiRequest<Booking>('/bookings', { method: 'POST', body: request });
  } catch (error) {
    return checkoutFailure(error, locale, { failed: t.failed, expired: t.sessionExpired });
  }
  redirect(`/${localeSegment(locale)}/reserva/${booking.id}`);
}
