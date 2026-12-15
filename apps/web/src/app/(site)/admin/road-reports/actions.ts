'use server';

import { refresh } from 'next/cache';
import type { FormState } from '@/lib/form-state';
import { apiRequest } from '@/lib/server/api';
import { failure, text } from '@/lib/server/form-actions';

const MESSAGES = {
  VALIDATION_FAILED: 'Para descartar escribe el motivo (mínimo 3 letras).',
  NOT_FOUND: 'El reporte ya no existe.',
  ROAD_REPORT_CLOSED: 'Otra persona ya decidió este reporte. Actualiza la lista.',
};

async function decide(
  action: 'verify' | 'resolve' | 'reject',
  form: FormData,
  success: string,
): Promise<FormState> {
  try {
    await apiRequest(
      `/admin/road-reports/${encodeURIComponent(text(form, 'reportId'))}/${action}`,
      {
        method: 'POST',
        body: { note: text(form, 'note') },
      },
    );
  } catch (error) {
    return failure(error, MESSAGES);
  }
  refresh();
  return { success };
}

/** Checked by staff: the report stays up for a full period, with the «Verificado» mark (ADR-128). */
export async function verifyRoadReport(_: FormState, form: FormData): Promise<FormState> {
  return decide('verify', form, 'Reporte verificado.');
}

export async function resolveRoadReport(_: FormState, form: FormData): Promise<FormState> {
  return decide('resolve', form, 'Reporte marcado como resuelto.');
}

export async function rejectRoadReport(_: FormState, form: FormData): Promise<FormState> {
  return decide('reject', form, 'Reporte descartado.');
}
