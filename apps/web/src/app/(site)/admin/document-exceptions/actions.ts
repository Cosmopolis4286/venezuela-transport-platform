'use server';

import {
  DOCUMENT_EXCEPTION_CEILING_DAYS,
  EXCEPTIONABLE_DOCUMENT_KINDS,
  type DocumentExceptionRule,
} from '@vtp/shared-types';
import { refresh } from 'next/cache';
import type { FormState } from '@/lib/form-state';
import { apiRequest } from '@/lib/server/api';
import { failure, text } from '@/lib/server/form-actions';

const MESSAGES = {
  VALIDATION_FAILED: `Revisa los datos: los días van de 1 a ${DOCUMENT_EXCEPTION_CEILING_DAYS} y el motivo debe explicar el caso (mínimo 10 letras).`,
  DOCUMENT_EXCEPTION_NOT_ALLOWED: 'La regla actual no permite una excepción para ese documento.',
  DOCUMENT_EXCEPTION_TOO_LONG: 'Los días pedidos superan lo que permite la regla.',
  DOCUMENT_EXCEPTION_EXISTS: 'Esta solicitud ya tuvo una excepción para ese documento.',
  DOCUMENT_EXCEPTION_UNNEEDED: 'Ese documento no hace falta o ya está en la solicitud.',
};

/** Which documents can be waived and for how many days at most (ADR-072); admins only. */
export async function saveDocumentExceptionRules(_: FormState, form: FormData): Promise<FormState> {
  const rules: DocumentExceptionRule[] = EXCEPTIONABLE_DOCUMENT_KINDS.flatMap((kind) =>
    form.get(`enabled:${kind}`) === 'on'
      ? [{ kind, maxDays: Number(text(form, `days:${kind}`)) }]
      : [],
  );
  try {
    await apiRequest('/admin/document-exception-rules', { method: 'PUT', body: { rules } });
  } catch (error) {
    return failure(error, MESSAGES);
  }
  refresh();
  return {
    success: rules.length
      ? 'Reglas guardadas. Solo valen para excepciones nuevas.'
      : 'Excepciones desactivadas: todos los documentos son obligatorios.',
  };
}

export async function grantDocumentException(_: FormState, form: FormData): Promise<FormState> {
  try {
    await apiRequest(
      `/admin/applications/${encodeURIComponent(text(form, 'applicationId'))}/exceptions`,
      {
        method: 'POST',
        body: {
          kind: text(form, 'kind'),
          days: Number(text(form, 'days')),
          reason: text(form, 'reason'),
        },
      },
    );
  } catch (error) {
    return failure(error, MESSAGES);
  }
  refresh();
  return {
    success:
      'Excepción concedida. El conductor debe abrir la app y confirmar las condiciones para que cuente.',
  };
}

export async function revokeDocumentException(_: FormState, form: FormData): Promise<FormState> {
  try {
    await apiRequest(
      `/admin/applications/${encodeURIComponent(text(form, 'applicationId'))}/exceptions/${encodeURIComponent(text(form, 'exceptionId'))}`,
      { method: 'DELETE' },
    );
  } catch (error) {
    return failure(error, MESSAGES);
  }
  refresh();
  return { success: 'Excepción anulada: el conductor debe presentar el documento.' };
}
