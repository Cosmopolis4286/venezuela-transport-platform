'use server';

import { refresh } from 'next/cache';
import type { FormState } from '@/lib/form-state';
import { apiRequest } from '@/lib/server/api';
import { failure, text } from '@/lib/server/form-actions';

/** The line hands in (or replaces) one of its papers (ADR-203); the API checks the file by content. */
export async function uploadOrganizationDocument(_: FormState, form: FormData): Promise<FormState> {
  const file = form.get('file');
  if (!(file instanceof File) || file.size === 0) return { error: 'Elige el archivo a subir.' };
  const body = new FormData();
  body.set('file', file);
  const expiresOn = text(form, 'expiresOn');
  if (expiresOn) body.set('expiresOn', expiresOn);
  try {
    await apiRequest(
      `/organizations/${encodeURIComponent(text(form, 'organizationId'))}/documents/${encodeURIComponent(text(form, 'kind'))}`,
      { method: 'PUT', body },
    );
  } catch (error) {
    return failure(error, {
      VALIDATION_FAILED: 'Sube una foto JPG, PNG o un PDF; si pones vencimiento, que sea futuro.',
      PAYLOAD_TOO_LARGE: 'El archivo es demasiado grande.',
    });
  }
  refresh();
  return { success: 'Documento enviado a revisión.' };
}
