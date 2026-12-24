'use server';

import { refresh } from 'next/cache';
import { redirect } from 'next/navigation';
import type { FormState } from '@/lib/form-state';
import { apiRequest } from '@/lib/server/api';
import { failure, text } from '@/lib/server/form-actions';
import { readDeparture, readItem } from '@/lib/tourism-form';

const MESSAGES = {
  VALIDATION_FAILED:
    'Revisa los datos: la dirección usa solo minúsculas, números y guiones; el precio es un número positivo; el título en español es obligatorio.',
  CONFLICT: 'Ya existe una oferta con esa dirección.',
};

/** Creates an offer and goes back to the list. */
export async function createTourismItem(_: FormState, form: FormData): Promise<FormState> {
  try {
    await apiRequest('/admin/tourism', { method: 'POST', body: readItem(form) });
  } catch (error) {
    return failure(error, MESSAGES);
  }
  redirect('/admin/tourism');
}

/** Saves an offer (the hidden `id` field says which). */
export async function updateTourismItem(_: FormState, form: FormData): Promise<FormState> {
  const id = text(form, 'id');
  try {
    await apiRequest(`/admin/tourism/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: readItem(form),
    });
  } catch (error) {
    return failure(error, MESSAGES);
  }
  refresh();
  return { success: 'Oferta guardada. La web se actualiza en unos minutos.' };
}

export async function deleteTourismItem(_: FormState, form: FormData): Promise<FormState> {
  const id = text(form, 'id');
  try {
    await apiRequest(`/admin/tourism/${encodeURIComponent(id)}`, { method: 'DELETE' });
  } catch (error) {
    return failure(error);
  }
  redirect('/admin/tourism');
}

const DEPARTURE_MESSAGES = {
  VALIDATION_FAILED:
    'Revisa los datos: la fecha debe ser futura, los cupos van de 1 a 200 y el precio es un número positivo.',
  CONFLICT: 'No se pudo guardar: ya hay una salida a esa hora o hay cupos vendidos.',
};

/** Adds a departure to the offer in the hidden `itemId` field. */
export async function addTourismDeparture(_: FormState, form: FormData): Promise<FormState> {
  const itemId = text(form, 'itemId');
  try {
    await apiRequest(`/admin/tourism/${encodeURIComponent(itemId)}/departures`, {
      method: 'POST',
      body: readDeparture(form),
    });
  } catch (error) {
    return failure(error, DEPARTURE_MESSAGES);
  }
  refresh();
  return { success: 'Salida agregada.' };
}

export async function updateTourismDeparture(_: FormState, form: FormData): Promise<FormState> {
  const id = text(form, 'id');
  try {
    await apiRequest(`/admin/tourism/departures/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: readDeparture(form),
    });
  } catch (error) {
    return failure(error, DEPARTURE_MESSAGES);
  }
  refresh();
  return { success: 'Salida guardada.' };
}

export async function deleteTourismDeparture(_: FormState, form: FormData): Promise<FormState> {
  const id = text(form, 'id');
  try {
    await apiRequest(`/admin/tourism/departures/${encodeURIComponent(id)}`, { method: 'DELETE' });
  } catch (error) {
    return failure(error, DEPARTURE_MESSAGES);
  }
  refresh();
  return { success: 'Salida borrada.' };
}

/** Finance cancels a paid booking and sends back a share of it (ADR-264). */
export async function refundTourismBooking(_: FormState, form: FormData): Promise<FormState> {
  const id = text(form, 'id');
  try {
    await apiRequest(`/admin/tourism-bookings/${encodeURIComponent(id)}/refund`, {
      method: 'POST',
      body: {
        refundPercent: Number(text(form, 'refundPercent')),
        ...(text(form, 'seats') ? { seats: Number(text(form, 'seats')) } : {}),
      },
    });
  } catch (error) {
    return failure(error);
  }
  refresh();
  return { success: 'Reserva cancelada. El reembolso quedó en la cola de reembolsos.' };
}

/** Adds an uploaded photo to the offer's gallery (platform admins). */
export async function uploadTourismPhoto(_: FormState, form: FormData): Promise<FormState> {
  const file = form.get('file');
  if (!(file instanceof File) || file.size === 0) return { error: 'Elige una foto JPG o PNG.' };
  const body = new FormData();
  body.set('file', file);
  try {
    await apiRequest(`/admin/tourism/${encodeURIComponent(text(form, 'id'))}/photos`, {
      method: 'POST',
      body,
    });
  } catch (error) {
    return failure(error);
  }
  refresh();
  return { success: 'Foto agregada a la galería.' };
}

/** Shows or hides a traveler's review. */
export async function setTourismReviewHidden(_: FormState, form: FormData): Promise<FormState> {
  try {
    await apiRequest(`/admin/tourism/reviews/${encodeURIComponent(text(form, 'id'))}/hidden`, {
      method: 'POST',
      body: { hidden: text(form, 'hidden') === 'true' },
    });
  } catch (error) {
    return failure(error);
  }
  refresh();
  return { success: 'Listo.' };
}

/** Answers a review in public; an empty text removes the answer. */
export async function replyTourismReview(_: FormState, form: FormData): Promise<FormState> {
  try {
    await apiRequest(`/admin/tourism/reviews/${encodeURIComponent(text(form, 'id'))}/reply`, {
      method: 'PUT',
      body: { reply: text(form, 'reply') },
    });
  } catch (error) {
    return failure(error);
  }
  refresh();
  return { success: 'Respuesta guardada.' };
}
