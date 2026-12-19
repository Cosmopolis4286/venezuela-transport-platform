'use server';

import { PAYMENT_METHODS, localeSegment, type PaymentMethod } from '@vtp/shared-types';
import { redirect } from 'next/navigation';
import { MESSAGES } from '@/i18n/messages';
import type { FormState } from '@/lib/form-state';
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
  redirect(`/${localeSegment(locale)}/reserva/${bookingId}`);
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

/** Only while the simulated provider is active (tests). */
export async function simulatePayment(_state: FormState, form: FormData): Promise<FormState> {
  return run(form, ({ paymentId }) =>
    apiRequest(`/me/payments/${paymentId}/simulate`, { method: 'POST' }),
  );
}
