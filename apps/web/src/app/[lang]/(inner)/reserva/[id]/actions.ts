'use server';

import {
  PAYMENT_METHODS,
  PASSWORD_MIN_LENGTH,
  localeSegment,
  PROBLEM_KINDS,
  type ProblemKind,
  type PaymentMethod,
} from '@vtp/shared-types';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { MESSAGES } from '@/i18n/messages';
import type { FormState } from '@/lib/form-state';
import { allValid, tidyName, validatePassengers } from '@/lib/checkout';
import { apiRequest } from '@/lib/server/api';
import { checkoutFailure, formLocale, isUuid } from '@/lib/server/checkout';
import { text } from '@/lib/server/form-actions';

/** Every action of the payment page ends by showing the booking again, as it is now. */
async function run(
  form: FormData,
  call: (ids: { bookingId: string; paymentId: string }) => Promise<unknown>,
): Promise<FormState> {
  const locale = formLocale(form);
  const t = MESSAGES[locale].checkout;
  const bookingId = text(form, 'bookingId');
  const paymentId = text(form, 'paymentId');
  if (!isUuid(bookingId) || (paymentId && !isUuid(paymentId))) return { error: t.failed };
  try {
    await call({ bookingId, paymentId });
  } catch (error) {
    return checkoutFailure(error, locale, { failed: t.failed, expired: t.sessionExpired });
  }
  // Opened from the portal, the booking is shown again inside the portal.
  redirect(
    form.get('portal') === '1'
      ? `/portal/bookings/${bookingId}`
      : `/${localeSegment(locale)}/reserva/${bookingId}`,
  );
}

/** Starts a payment with one of the offered methods (the API converts the amount). */
export async function startPayment(_state: FormState, form: FormData): Promise<FormState> {
  const method = text(form, 'method') as PaymentMethod;
  if (!PAYMENT_METHODS.includes(method))
    return { error: MESSAGES[formLocale(form)].checkout.failed };
  return run(form, ({ bookingId }) =>
    apiRequest(`/me/bookings/${bookingId}/payments`, { method: 'POST', body: { method } }),
  );
}

/** "I paid": the operation number of a pago móvil or transfer, which staff then verify. */
export async function reportPayment(_state: FormState, form: FormData): Promise<FormState> {
  const operationNumber = text(form, 'operationNumber');
  return run(form, ({ paymentId }) =>
    apiRequest(`/me/payments/${paymentId}/report`, { method: 'POST', body: { operationNumber } }),
  );
}

/**
 * Cancels the booking: held seats are released; a paid one is refunded by the operator's policy
 * (the API decides the amount and whether it is still allowed).
 */
export async function cancelBooking(_state: FormState, form: FormData): Promise<FormState> {
  return run(form, ({ bookingId }) =>
    apiRequest(`/me/bookings/${bookingId}/cancel`, { method: 'POST' }),
  );
}

/** Only while the simulated provider is active (tests). */
export async function simulatePayment(_state: FormState, form: FormData): Promise<FormState> {
  return run(form, ({ paymentId }) =>
    apiRequest(`/me/payments/${paymentId}/simulate`, { method: 'POST' }),
  );
}

/**
 * A guest turns the browser's session into an account (ADR-034): the same bookings, now with an
 * e-mail and password. The API refuses an e-mail that already has an account.
 */
export async function saveAccount(_state: FormState, form: FormData): Promise<FormState> {
  const locale = formLocale(form);
  const t = MESSAGES[locale].checkout;
  const bookingId = text(form, 'bookingId');
  const firstName = tidyName(text(form, 'firstName'));
  const lastName = tidyName(text(form, 'lastName'));
  const email = text(form, 'email').toLowerCase();
  const password = String(form.get('password') ?? '');
  const names = validatePassengers([
    { firstName, lastName, documentType: 'V', documentNumber: '00000' },
  ]);
  if (
    !isUuid(bookingId) ||
    !allValid(names) ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
    email.length > 254 ||
    password.length < PASSWORD_MIN_LENGTH ||
    password.length > 128
  ) {
    return { error: t.accountInvalid };
  }
  try {
    await apiRequest('/me/account', {
      method: 'POST',
      body: { email, password, firstName, lastName },
    });
  } catch (error) {
    return checkoutFailure(error, locale, { failed: t.failed, expired: t.sessionExpired });
  }
  redirect(`/${localeSegment(locale)}/reserva/${bookingId}?cuenta=1`);
}

/** E-mails the link to the tickets of a paid booking (ADR-168). */
export async function emailTickets(_state: FormState, form: FormData): Promise<FormState> {
  const locale = formLocale(form);
  const t = MESSAGES[locale].checkout;
  const bookingId = text(form, 'bookingId');
  const email = text(form, 'email');
  if (!isUuid(bookingId) || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { error: t.emailInvalid };
  }
  try {
    await apiRequest(`/me/bookings/${bookingId}/email`, {
      method: 'POST',
      body: { email, locale },
    });
  } catch (error) {
    return checkoutFailure(error, locale, { failed: t.failed, expired: t.sessionExpired });
  }
  return { success: t.emailSent };
}

/** Sends one incident report for a confirmed booking (ADR-059). */
export async function reportBookingProblem(_state: FormState, form: FormData): Promise<FormState> {
  const locale = formLocale(form);
  const t = MESSAGES[locale].checkout;
  const bookingId = text(form, 'bookingId');
  const kind = text(form, 'kind') as ProblemKind;
  const comment = text(form, 'comment').trim();
  if (!isUuid(bookingId) || !PROBLEM_KINDS.includes(kind) || comment.length > 500) {
    return { error: t.failed };
  }
  try {
    await apiRequest(`/me/bookings/${bookingId}/problem-report`, {
      method: 'POST',
      body: { kind, ...(comment ? { comment } : {}) },
    });
  } catch (error) {
    return checkoutFailure(error, locale, { failed: t.failed, expired: t.sessionExpired });
  }
  const path =
    form.get('portal') === '1'
      ? `/portal/bookings/${bookingId}`
      : `/${localeSegment(locale)}/reserva/${bookingId}`;
  revalidatePath(path);
  return {
    success:
      locale === 'en'
        ? 'Your report was sent.'
        : locale === 'pt-BR'
          ? 'Seu relato foi enviado.'
          : 'Tu reporte fue enviado.',
  };
}

/** The passenger writes back to the company's answer on their report (ADR-345). */
export async function followUpBookingProblem(
  _state: FormState,
  form: FormData,
): Promise<FormState> {
  const locale = formLocale(form);
  const t = MESSAGES[locale].checkout;
  const bookingId = text(form, 'bookingId');
  const body = text(form, 'body').trim();
  if (!isUuid(bookingId) || body.length < 3 || body.length > 500) return { error: t.failed };
  try {
    await apiRequest(`/me/bookings/${bookingId}/problem-report/messages`, {
      method: 'POST',
      body: { body },
    });
  } catch (error) {
    return checkoutFailure(error, locale, { failed: t.failed, expired: t.sessionExpired });
  }
  const path =
    form.get('portal') === '1'
      ? `/portal/bookings/${bookingId}`
      : `/${localeSegment(locale)}/reserva/${bookingId}`;
  revalidatePath(path);
  return {
    success:
      locale === 'en'
        ? 'Your reply was sent to the operator.'
        : locale === 'pt-BR'
          ? 'Sua resposta foi enviada à empresa.'
          : 'Tu respuesta fue enviada a la empresa.',
  };
}
