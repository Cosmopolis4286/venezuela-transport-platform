'use server';

import { refresh } from 'next/cache';
import type { FormState } from '@/lib/form-state';
import { apiRequest } from '@/lib/server/api';
import { failure, text } from '@/lib/server/form-actions';

export async function uploadOrganizationBrandLogo(
  _: FormState,
  form: FormData,
): Promise<FormState> {
  const file = form.get('file');
  if (!(file instanceof File) || file.size === 0) return { error: 'Elige la imagen del logo.' };
  const body = new FormData();
  body.set('file', file);
  try {
    await apiRequest(
      `/organizations/${encodeURIComponent(text(form, 'organizationId'))}/brand-logo`,
      { method: 'PUT', body },
    );
  } catch (error) {
    return failure(error, {
      VALIDATION_FAILED: 'Sube una imagen JPG o PNG de hasta 2 MB.',
      PAYLOAD_TOO_LARGE: 'La imagen pesa más de 2 MB.',
    });
  }
  refresh();
  return { success: 'Logo guardado.' };
}

export async function removeOrganizationBrandLogo(
  _: FormState,
  form: FormData,
): Promise<FormState> {
  try {
    await apiRequest(
      `/organizations/${encodeURIComponent(text(form, 'organizationId'))}/brand-logo`,
      { method: 'DELETE' },
    );
  } catch (error) {
    return failure(error);
  }
  refresh();
  return { success: 'Se restableció el diseño predeterminado.' };
}
