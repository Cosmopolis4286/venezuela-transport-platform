'use server';

import { HELP_AUDIENCES, LOCALES, type HelpContent } from '@vtp/shared-types';
import { refresh } from 'next/cache';
import type { FormState } from '@/lib/form-state';
import { apiRequest } from '@/lib/server/api';
import { failure, text } from '@/lib/server/form-actions';

/** Creates a help entry, or saves it when the form carries its `id`. */
export async function saveHelpEntry(_: FormState, form: FormData): Promise<FormState> {
  const id = text(form, 'id');
  const content: HelpContent = {};
  for (const locale of LOCALES) {
    content[locale] = { title: text(form, `title:${locale}`), body: text(form, `body:${locale}`) };
  }
  const body = {
    kind: text(form, 'kind'),
    audiences: HELP_AUDIENCES.filter((audience) => form.get(`audience:${audience}`) === 'on'),
    published: form.get('published') === 'on',
    date: text(form, 'date') || null,
    // The field is a local Venezuelan time (UTC-4, no daylight saving).
    publishAt: text(form, 'publishAt') ? `${text(form, 'publishAt')}:00-04:00` : null,
    notify: form.get('notify') === 'on',
    content,
  };
  try {
    await apiRequest(id ? `/admin/help/${encodeURIComponent(id)}` : '/admin/help', {
      method: id ? 'PUT' : 'POST',
      body,
    });
  } catch (error) {
    return failure(error);
  }
  refresh();
  return { success: id ? 'Guardado.' : 'Entrada creada.' };
}

export async function deleteHelpEntry(_: FormState, form: FormData): Promise<FormState> {
  try {
    await apiRequest(`/admin/help/${encodeURIComponent(text(form, 'id'))}`, { method: 'DELETE' });
  } catch (error) {
    return failure(error);
  }
  refresh();
  return { success: 'Eliminada.' };
}

/** Copies the built-in content into the editor (only while it is empty). */
export async function loadHelpDefaults(_: FormState): Promise<FormState> {
  try {
    await apiRequest('/admin/help/defaults', { method: 'POST' });
  } catch (error) {
    return failure(error);
  }
  refresh();
  return { success: 'Contenido base cargado.' };
}
