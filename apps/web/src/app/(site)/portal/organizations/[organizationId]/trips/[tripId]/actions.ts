'use server';

import { refresh } from 'next/cache';
import type { FormState } from '@/lib/form-state';
import { apiRequest } from '@/lib/server/api';
import { failure, text } from '@/lib/server/form-actions';

const base = (form: FormData) =>
  `/organizations/${encodeURIComponent(text(form, 'organizationId'))}/trips/${encodeURIComponent(text(form, 'tripId'))}/walk-ins`;

/** Writes down someone who boards with no booking (ADR-317). */
export async function recordWalkIn(_: FormState, form: FormData): Promise<FormState> {
  const documentNumber = text(form, 'documentNumber');
  try {
    await apiRequest(base(form), {
      method: 'POST',
      body: {
        firstName: text(form, 'firstName'),
        lastName: text(form, 'lastName'),
        ...(documentNumber ? { documentType: text(form, 'documentType'), documentNumber } : {}),
      },
    });
  } catch (error) {
    return failure(error, {
      VALIDATION_FAILED:
        'Escribe nombre y apellido. Si das el documento, que tenga al menos 4 caracteres.',
      NOT_FOUND: 'No encontramos ese viaje.',
    });
  }
  refresh();
  return { success: 'Pasajero anotado.' };
}

export async function voidWalkIn(_: FormState, form: FormData): Promise<FormState> {
  try {
    await apiRequest(`${base(form)}/${encodeURIComponent(text(form, 'walkInId'))}/void`, {
      method: 'POST',
      body: { reason: text(form, 'reason') },
    });
  } catch (error) {
    return failure(error, {
      VALIDATION_FAILED: 'Escribe por qué se anula (mínimo 3 letras).',
      NOT_FOUND: 'Ese pasajero ya estaba anulado.',
    });
  }
  refresh();
  return { success: 'Anotación anulada.' };
}
