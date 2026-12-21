'use server';

import { refresh } from 'next/cache';
import type { FormState } from '@/lib/form-state';
import { apiRequest } from '@/lib/server/api';
import { failure, text } from '@/lib/server/form-actions';

/** The line marks a cash closing with differences as reviewed (ADR-186); the API checks `finance.manage`. */
export async function reviewClosure(_: FormState, form: FormData): Promise<FormState> {
  try {
    await apiRequest(
      `/organizations/${encodeURIComponent(text(form, 'organizationId'))}/trip-closures/${encodeURIComponent(text(form, 'closureId'))}/review`,
      { method: 'POST', body: { notes: text(form, 'notes') } },
    );
  } catch (error) {
    return failure(error, {
      VALIDATION_FAILED: 'Escribe una nota de al menos 3 letras (máximo 500).',
    });
  }
  refresh();
  return { success: 'Cierre revisado.' };
}
