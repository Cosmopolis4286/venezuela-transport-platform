'use server';

import { formatAccessCode, type CreatedIndependentAccessCode } from '@vtp/shared-types';
import { refresh } from 'next/cache';
import type { FormState } from '@/lib/form-state';
import { apiRequest } from '@/lib/server/api';
import { failure, text } from '@/lib/server/form-actions';

const MESSAGES = {
  VALIDATION_FAILED: 'Revisa los datos: nombre, apellido y cédula.',
  INDEPENDENTS_NOT_AVAILABLE:
    'Todavía no hay una línea de VTP para ese vehículo. Créala en «Independientes».',
  APPLICATION_DUPLICATE: 'Esa cédula ya tiene una solicitud abierta o un conductor aprobado.',
  ACCESS_CODE_PENDING: 'Esa cédula ya tiene un código sin usar: anúlalo o espera a que venza.',
  NOT_FOUND: 'Ese código ya se usó o se anuló.',
};

/** A one-use code for an independent driver without e-mail; shown once, in the answer (ADR-065). */
export async function createIndependentCode(_: FormState, form: FormData): Promise<FormState> {
  let created: CreatedIndependentAccessCode;
  try {
    created = await apiRequest<CreatedIndependentAccessCode>('/admin/independent-access-codes', {
      method: 'POST',
      body: {
        firstName: text(form, 'firstName'),
        lastName: text(form, 'lastName'),
        mode: text(form, 'mode'),
        documentType: text(form, 'documentType'),
        documentNumber: text(form, 'documentNumber'),
      },
    });
  } catch (error) {
    return failure(error, MESSAGES);
  }
  refresh();
  return {
    success: `Código: ${formatAccessCode(created.code)}. Dáselo al conductor ahora: no se vuelve a mostrar. Sirve una vez y vence en 7 días.`,
  };
}

export async function revokeIndependentCode(_: FormState, form: FormData): Promise<FormState> {
  try {
    await apiRequest(
      `/admin/independent-access-codes/${encodeURIComponent(text(form, 'codeId'))}`,
      { method: 'DELETE' },
    );
  } catch (error) {
    return failure(error, MESSAGES);
  }
  refresh();
  return { success: 'Código anulado.' };
}
