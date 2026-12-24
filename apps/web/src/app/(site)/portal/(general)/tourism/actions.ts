'use server';

import { PAYMENT_METHODS, type PaymentMethod, type TourismBooking } from '@vtp/shared-types';
import { refresh } from 'next/cache';
import { redirect } from 'next/navigation';
import type { FormState } from '@/lib/form-state';
import { apiRequest } from '@/lib/server/api';
import { failure, text } from '@/lib/server/form-actions';

const MESSAGES = {
  VALIDATION_FAILED: 'Revisa los datos: nombre, teléfono y la cantidad de cupos.',
};

const isUuid = (value: string) => /^[0-9a-f-]{36}$/i.test(value);

/** Holds the seats and goes to the booking, where it is paid. */
export async function bookTourism(_: FormState, form: FormData): Promise<FormState> {
  const seats = Number(text(form, 'seats'));
  let id: string;
  try {
    const booking = await apiRequest<TourismBooking>('/me/tourism-bookings', {
      method: 'POST',
      body: {
        departureId: text(form, 'departureId'),
        seats: Number.isInteger(seats) ? seats : 0,
        contactName: text(form, 'contactName'),
        contactPhone: text(form, 'contactPhone'),
      },
    });
    id = booking.id;
  } catch (error) {
    return failure(error, MESSAGES);
  }
  redirect(`/portal/tourism/${id}`);
}

/** Every action on the booking page ends by showing the booking again, as it is now. */
async function run(
  form: FormData,
  call: (ids: { bookingId: string; paymentId: string }) => Promise<unknown>,
): Promise<FormState> {
  const bookingId = text(form, 'bookingId');
  const paymentId = text(form, 'paymentId');
  if (!isUuid(bookingId) || (paymentId && !isUuid(paymentId))) {
    return { error: 'No se pudo completar la acción.' };
  }
  try {
    await call({ bookingId, paymentId });
  } catch (error) {
    return failure(error);
  }
  redirect(`/portal/tourism/${bookingId}`);
}

export async function startTourismPayment(_: FormState, form: FormData): Promise<FormState> {
  const method = text(form, 'method') as PaymentMethod;
  if (!PAYMENT_METHODS.includes(method)) return { error: 'Método de pago no válido.' };
  return run(form, ({ bookingId }) =>
    apiRequest(`/me/tourism-bookings/${bookingId}/payments`, { method: 'POST', body: { method } }),
  );
}

export async function reportTourismPayment(_: FormState, form: FormData): Promise<FormState> {
  const operationNumber = text(form, 'operationNumber');
  return run(form, ({ paymentId }) =>
    apiRequest(`/me/payments/${paymentId}/report`, { method: 'POST', body: { operationNumber } }),
  );
}

/** Only while the simulated provider is active (tests). */
export async function simulateTourismPayment(_: FormState, form: FormData): Promise<FormState> {
  return run(form, ({ paymentId }) =>
    apiRequest(`/me/payments/${paymentId}/simulate`, { method: 'POST' }),
  );
}

export async function cancelTourismBooking(_: FormState, form: FormData): Promise<FormState> {
  return run(form, ({ bookingId }) =>
    apiRequest(`/me/tourism-bookings/${bookingId}/cancel`, { method: 'POST' }),
  );
}

/** The traveler's opinion of a trip they took. */
export async function reviewTourismBooking(_: FormState, form: FormData): Promise<FormState> {
  const bookingId = text(form, 'bookingId');
  try {
    await apiRequest(`/me/tourism-bookings/${encodeURIComponent(bookingId)}/review`, {
      method: 'POST',
      body: { rating: Number(text(form, 'rating')), comment: text(form, 'comment') || undefined },
    });
  } catch (error) {
    return failure(error, MESSAGES);
  }
  refresh();
  return { success: '¡Gracias por tu opinión!' };
}
