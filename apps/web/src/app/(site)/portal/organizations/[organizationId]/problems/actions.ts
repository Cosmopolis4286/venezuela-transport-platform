'use server';

import { refresh } from 'next/cache';
import type { FormState } from '@/lib/form-state';
import { apiRequest } from '@/lib/server/api';
import { failure, text } from '@/lib/server/form-actions';

/** The company answers a passenger's problem report (ADR-059); the API checks `operations.dispatch`. */
export async function resolveProblem(_: FormState, form: FormData): Promise<FormState> {
  try {
    await apiRequest(
      `/organizations/${encodeURIComponent(text(form, 'organizationId'))}/problem-reports/${encodeURIComponent(text(form, 'reportId'))}/resolve`,
      { method: 'POST', body: { resolution: text(form, 'resolution') } },
    );
  } catch (error) {
    return failure(error, {
      VALIDATION_FAILED: 'Escribe una respuesta de al menos 3 letras (máximo 500).',
    });
  }
  refresh();
  return { success: 'Respuesta enviada: el pasajero la ve en su reserva.' };
}
