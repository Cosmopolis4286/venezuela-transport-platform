'use server';

import {
  LOCALES,
  TOURISM_KINDS,
  type SaveTourismItemRequest,
  type TourismKind,
} from '@vtp/shared-types';
import { refresh } from 'next/cache';
import { redirect } from 'next/navigation';
import type { FormState } from '@/lib/form-state';
import { apiRequest } from '@/lib/server/api';
import { failure, text } from '@/lib/server/form-actions';

const MESSAGES = {
  VALIDATION_FAILED:
    'Revisa los datos: la dirección usa solo minúsculas, números y guiones; el precio es un número positivo; el título en español es obligatorio.',
  CONFLICT: 'Ya existe una oferta con esa dirección.',
};

function readItem(form: FormData): SaveTourismItemRequest {
  const kind = text(form, 'kind');
  const price = text(form, 'priceFrom').replace(',', '.');
  const content: SaveTourismItemRequest['content'] = {};
  for (const locale of LOCALES) {
    content[locale] = {
      title: text(form, `title:${locale}`),
      summary: text(form, `summary:${locale}`),
      body: text(form, `body:${locale}`),
      image: text(form, `image:${locale}`),
      includes: text(form, `includes:${locale}`),
      excludes: text(form, `excludes:${locale}`),
      cancellation: text(form, `cancellation:${locale}`),
    };
  }
  return {
    slug: text(form, 'slug'),
    kind: (TOURISM_KINDS as readonly string[]).includes(kind) ? (kind as TourismKind) : 'package',
    published: form.get('published') === 'on',
    featured: form.get('featured') === 'on',
    position: Number(text(form, 'position') || 100),
    city: text(form, 'city'),
    state: text(form, 'state'),
    priceFrom: price || null,
    durationLabel: text(form, 'durationLabel') || null,
    // One address per line.
    gallery: text(form, 'gallery')
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean),
    content,
  };
}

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
