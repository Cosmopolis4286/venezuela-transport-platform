'use server';

import { refresh } from 'next/cache';
import type { FormState } from '@/lib/form-state';
import { apiRequest } from '@/lib/server/api';
import { failure, text } from '@/lib/server/form-actions';

const path = (form: FormData, action: string) =>
  `/admin/stop-proposals/${encodeURIComponent(text(form, 'proposalId'))}/${action}`;

/** Approves a proposed locality: it becomes a stop, in the zone chosen or the one it falls in. */
export async function approveProposal(_: FormState, form: FormData): Promise<FormState> {
  const zone = text(form, 'zoneId');
  try {
    await apiRequest(path(form, 'approve'), {
      method: 'POST',
      body: {
        name: text(form, 'name') || undefined,
        city: text(form, 'city') || undefined,
        state: text(form, 'state') || undefined,
        // '' = by the point (the default), 'none' = no zone, otherwise that zone.
        ...(zone === 'none' ? { zoneId: null } : zone ? { zoneId: zone } : {}),
      },
    });
  } catch (error) {
    return failure(error, {
      VALIDATION_FAILED: 'Revisa el nombre, la ciudad y el estado.',
    });
  }
  refresh();
  return { success: 'Aprobada: ya es una parada y avisamos al conductor.' };
}

/** The locality already exists as another stop. */
export async function mergeProposal(_: FormState, form: FormData): Promise<FormState> {
  try {
    await apiRequest(path(form, 'merge'), {
      method: 'POST',
      body: { stopId: text(form, 'stopId') },
    });
  } catch (error) {
    return failure(error, {
      VALIDATION_FAILED: 'Elige la parada que ya existe.',
    });
  }
  refresh();
  return { success: 'Unida a la parada existente; avisamos al conductor.' };
}

export async function rejectProposal(_: FormState, form: FormData): Promise<FormState> {
  try {
    await apiRequest(path(form, 'reject'), {
      method: 'POST',
      body: { reason: text(form, 'reason') },
    });
  } catch (error) {
    return failure(error, {
      VALIDATION_FAILED: 'Escribe el motivo (lo verá el conductor).',
    });
  }
  refresh();
  return { success: 'Rechazada; avisamos al conductor.' };
}
