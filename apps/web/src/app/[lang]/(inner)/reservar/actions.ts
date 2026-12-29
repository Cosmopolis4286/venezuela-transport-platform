'use server';

import {
  localeSegment,
  type Booking,
  type CreateBookingRequest,
  type SeatPickRequest,
  type SeatPickResult,
} from '@vtp/shared-types';
import { redirect } from 'next/navigation';
import { MESSAGES } from '@/i18n/messages';
import { allValid, parsePassengers, phoneError, validatePassengers } from '@/lib/checkout';
import type { FormState } from '@/lib/form-state';
import { ApiError, apiRequest } from '@/lib/server/api';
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
    ...(text(form, 'idempotencyKey') ? { idempotencyKey: text(form, 'idempotencyKey') } : {}),
    ...(text(form, 'pickToken') ? { pickToken: text(form, 'pickToken') } : {}),
    ...(text(form, 'contactPhone') ? { contactPhone: text(form, 'contactPhone') } : {}),
    ...(form.get('minorAuthorization') === 'on' ? { minorAuthorization: true } : {}),
    // Also pay the free seats (ADR-220); the price the person saw travels with it.
    ...(form.get('buyEmptySeats') === 'on' && text(form, 'expectedEmptyFares')
      ? { buyEmptySeats: true, expectedEmptyFares: text(form, 'expectedEmptyFares') }
      : {}),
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
  // The portal's own booking page when the person booked from inside it (ADR-380).
  redirect(
    form.get('portal') === '1'
      ? `/portal/bookings/${booking.id}`
      : `/${localeSegment(locale)}/reserva/${booking.id}`,
  );
}

/**
 * Keeps the seats the person picked for a few minutes (ADR-175). Never throws: a taken seat comes
 * back as `taken` so the form can tell the person, anything else is ignored (booking checks again).
 */
export async function pickSeats(
  request: SeatPickRequest,
): Promise<{ ok: true; result: SeatPickResult } | { ok: false; taken: boolean }> {
  try {
    const result = await apiRequest<SeatPickResult>('/trips/seat-picks', {
      method: 'PUT',
      body: request,
      auth: false,
    });
    return { ok: true, result };
  } catch (error) {
    return { ok: false, taken: error instanceof ApiError && error.reason === 'SEAT_TAKEN' };
  }
}
