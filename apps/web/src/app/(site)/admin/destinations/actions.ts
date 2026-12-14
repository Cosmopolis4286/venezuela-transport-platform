'use server';

import { LOCALES, type DestinationContent } from '@vtp/shared-types';
import { refresh } from 'next/cache';
import type { FormState } from '@/lib/form-state';
import { apiRequest } from '@/lib/server/api';
import { failure, text } from '@/lib/server/form-actions';

/** Saves what the platform says about a city, per language; empty texts are removed. */
export async function saveDestination(_: FormState, form: FormData): Promise<FormState> {
  const stopId = text(form, 'stopId');
  const content: DestinationContent = {};
  for (const locale of LOCALES) {
    content[locale] = {
      summary: text(form, `summary:${locale}`),
      body: text(form, `body:${locale}`),
      image: text(form, `image:${locale}`),
    };
  }
  try {
    await apiRequest(`/admin/destinations/${encodeURIComponent(stopId)}`, {
      method: 'PUT',
      body: { content },
    });
  } catch (error) {
    return failure(error);
  }
  refresh();
  return { success: 'Destino guardado. La web se actualiza en unos minutos.' };
}
