'use server';

import { refresh } from 'next/cache';
import type { FormState } from '@/lib/form-state';
import { apiRequest } from '@/lib/server/api';
import { failure, text } from '@/lib/server/form-actions';

const MESSAGES = {
  VALIDATION_FAILED: 'Escribe el motivo (mínimo 3 letras).',
  NOT_FOUND: 'La reseña ya no existe o ya estaba oculta.',
};

/** Takes an abusive review down from the line's page, with the reason (ADR-073). */
export async function hideLineReview(_: FormState, form: FormData): Promise<FormState> {
  try {
    await apiRequest(`/admin/line-reviews/${encodeURIComponent(text(form, 'reviewId'))}/hide`, {
      method: 'POST',
      body: { reason: text(form, 'reason') },
    });
  } catch (error) {
    return failure(error, MESSAGES);
  }
  refresh();
  return { success: 'Reseña oculta: ya no se muestra ni cuenta en el promedio.' };
}

export async function unhideLineReview(_: FormState, form: FormData): Promise<FormState> {
  try {
    await apiRequest(`/admin/line-reviews/${encodeURIComponent(text(form, 'reviewId'))}/unhide`, {
      method: 'POST',
    });
  } catch (error) {
    return failure(error, MESSAGES);
  }
  refresh();
  return { success: 'Reseña restaurada.' };
}
