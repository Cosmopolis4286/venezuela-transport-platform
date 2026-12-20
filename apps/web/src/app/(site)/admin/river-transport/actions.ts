'use server';

import type { UpdateRiverTransportRequest } from '@vtp/shared-types';
import { refresh } from 'next/cache';
import type { FormState } from '@/lib/form-state';
import { apiRequest } from '@/lib/server/api';
import { failure } from '@/lib/server/form-actions';

const MESSAGES = { VALIDATION_FAILED: 'Indica si el transporte fluvial debe estar activo o no.' };

/** Turns river transport (boats) on or off (ADR-179). */
export async function saveRiverTransport(_: FormState, form: FormData): Promise<FormState> {
  const body: UpdateRiverTransportRequest = { enabled: form.get('enabled') === 'on' };
  try {
    await apiRequest('/admin/river-transport', { method: 'PUT', body });
  } catch (error) {
    return failure(error, MESSAGES);
  }
  refresh();
  return {
    success: body.enabled
      ? 'Transporte fluvial activado.'
      : 'Transporte fluvial desactivado. Las lanchas dejan de aparecer en las búsquedas.',
  };
}
