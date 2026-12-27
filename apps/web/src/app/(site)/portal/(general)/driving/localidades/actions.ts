'use server';

import { refresh } from 'next/cache';
import type { FormState } from '@/lib/form-state';
import { apiRequest } from '@/lib/server/api';
import { failure, text } from '@/lib/server/form-actions';

/** A driver proposes a locality that is not in the catalog (ADR-316). */
export async function proposeLocality(_: FormState, form: FormData): Promise<FormState> {
  const latitude = Number(text(form, 'latitude'));
  const longitude = Number(text(form, 'longitude'));
  if (
    !text(form, 'latitude') ||
    !text(form, 'longitude') ||
    !Number.isFinite(latitude + longitude)
  ) {
    return { error: 'Marca el lugar en el mapa antes de enviar.' };
  }
  try {
    await apiRequest('/me/stop-proposals', {
      method: 'POST',
      body: {
        name: text(form, 'name'),
        city: text(form, 'city'),
        state: text(form, 'state'),
        address: text(form, 'address') || undefined,
        note: text(form, 'note') || undefined,
        latitude,
        longitude,
      },
    });
  } catch (error) {
    return failure(error, {
      VALIDATION_FAILED:
        'Revisa los datos: el punto debe estar en Venezuela y el nombre, la ciudad y el estado son obligatorios.',
      FORBIDDEN: 'Solo los conductores pueden proponer una localidad.',
    });
  }
  refresh();
  return { success: 'La enviamos a revisión. Te avisamos cuando VTP responda.' };
}
