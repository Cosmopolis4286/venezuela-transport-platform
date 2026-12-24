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
  CONFLICT: 'Ya existe una oferta con esa dirección, o tiene reservas y no se puede borrar.',
};

const DEPARTURE_MESSAGES = {
  VALIDATION_FAILED:
    'Revisa los datos: la fecha debe ser futura, los cupos van de 1 a 200 y el precio es un número positivo.',
  CONFLICT: 'No se pudo guardar: ya hay una salida a esa hora o hay cupos vendidos.',
};

/** `/organizations/<id>/tourism`, the base of every call (the hidden `organizationId` field). */
const base = (form: FormData) =>
  `/organizations/${encodeURIComponent(text(form, 'organizationId'))}/tourism`;
const page = (form: FormData) => `/portal/organizations/${text(form, 'organizationId')}/tourism`;

/** Saves a new offer; the platform reviews it before it shows (ADR-261). */
export async function createOperatorOffer(_: FormState, form: FormData): Promise<FormState> {
  try {
    await apiRequest(base(form), { method: 'POST', body: readItem(form) });
  } catch (error) {
    return failure(error, MESSAGES);
  }
  redirect(page(form));
}

export async function updateOperatorOffer(_: FormState, form: FormData): Promise<FormState> {
  try {
    await apiRequest(`${base(form)}/${encodeURIComponent(text(form, 'id'))}`, {
      method: 'PUT',
      body: readItem(form),
    });
  } catch (error) {
    return failure(error, MESSAGES);
  }
  refresh();
  return { success: 'Oferta guardada.' };
}

export async function deleteOperatorOffer(_: FormState, form: FormData): Promise<FormState> {
  try {
    await apiRequest(`${base(form)}/${encodeURIComponent(text(form, 'id'))}`, {
      method: 'DELETE',
    });
  } catch (error) {
    return failure(error, MESSAGES);
  }
  redirect(page(form));
}

export async function addOperatorDeparture(_: FormState, form: FormData): Promise<FormState> {
  try {
    await apiRequest(`${base(form)}/${encodeURIComponent(text(form, 'itemId'))}/departures`, {
      method: 'POST',
      body: readDeparture(form),
    });
  } catch (error) {
    return failure(error, DEPARTURE_MESSAGES);
  }
  refresh();
  return { success: 'Salida agregada.' };
}

export async function updateOperatorDeparture(_: FormState, form: FormData): Promise<FormState> {
  try {
    await apiRequest(`${base(form)}/departures/${encodeURIComponent(text(form, 'id'))}`, {
      method: 'PUT',
      body: readDeparture(form),
    });
  } catch (error) {
    return failure(error, DEPARTURE_MESSAGES);
  }
  refresh();
  return { success: 'Salida guardada.' };
}

export async function deleteOperatorDeparture(_: FormState, form: FormData): Promise<FormState> {
  try {
    await apiRequest(`${base(form)}/departures/${encodeURIComponent(text(form, 'id'))}`, {
      method: 'DELETE',
    });
  } catch (error) {
    return failure(error, DEPARTURE_MESSAGES);
  }
  refresh();
  return { success: 'Salida borrada.' };
}

/** Adds an uploaded photo to the offer's gallery. */
export async function uploadOperatorPhoto(_: FormState, form: FormData): Promise<FormState> {
  const file = form.get('file');
  if (!(file instanceof File) || file.size === 0) return { error: 'Elige una foto JPG o PNG.' };
  const body = new FormData();
  body.set('file', file);
  try {
    await apiRequest(`${base(form)}/${encodeURIComponent(text(form, 'id'))}/photos`, {
      method: 'POST',
      body,
    });
  } catch (error) {
    return failure(error);
  }
  refresh();
  return { success: 'Foto agregada a la galería.' };
}

/** Answers a review of the company's offer; an empty text removes the answer. */
export async function replyOperatorReview(_: FormState, form: FormData): Promise<FormState> {
  try {
    await apiRequest(`${base(form)}/reviews/${encodeURIComponent(text(form, 'id'))}/reply`, {
      method: 'PUT',
      body: { reply: text(form, 'reply') },
    });
  } catch (error) {
    return failure(error);
  }
  refresh();
  return { success: 'Respuesta guardada.' };
}
