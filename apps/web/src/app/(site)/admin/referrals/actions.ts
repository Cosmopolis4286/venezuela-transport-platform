'use server';

import type { UpdateReferralSettingsRequest } from '@vtp/shared-types';
import { refresh } from 'next/cache';
import type { FormState } from '@/lib/form-state';
import { apiRequest } from '@/lib/server/api';
import { failure } from '@/lib/server/form-actions';

const MESSAGES = { VALIDATION_FAILED: 'Indica si el programa debe estar activo o no.' };

/** Turns the referral program on or off (ADR-113). */
export async function saveReferralSettings(_: FormState, form: FormData): Promise<FormState> {
  const body: UpdateReferralSettingsRequest = { enabled: form.get('enabled') === 'on' };
  try {
    await apiRequest('/admin/referrals', { method: 'PUT', body });
  } catch (error) {
    return failure(error, MESSAGES);
  }
  refresh();
  return {
    success: body.enabled
      ? 'Programa de invitaciones activado.'
      : 'Programa de invitaciones desactivado. Las reservas vuelven a pagar el cargo por servicio.',
  };
}
