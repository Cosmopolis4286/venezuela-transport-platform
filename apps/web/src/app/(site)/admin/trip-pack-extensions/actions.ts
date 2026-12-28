'use server';

import { refresh } from 'next/cache';
import type { FormState } from '@/lib/form-state';
import { apiRequest } from '@/lib/server/api';
import { failure, text } from '@/lib/server/form-actions';

// The API restricts this route to staff with `support.manage` (ADR-330).

const RULES = {
  VALIDATION_FAILED: 'Elige de 7 a 60 días y escribe el motivo (mínimo 5 letras).',
  PACK_ALREADY_EXTENDED: 'A este paquete ya se le extendió la vigencia una vez.',
  PACK_NOT_EXTENDABLE:
    'Este paquete no se puede extender: debe estar activo (o haber vencido hace menos de 7 días) y tener viajes sin usar.',
};

/** Extends a pack's validity once, for a justified reason; the passenger is told. */
export async function extendTripPack(_: FormState, form: FormData): Promise<FormState> {
  try {
    await apiRequest(`/admin/trip-packs/${encodeURIComponent(text(form, 'code'))}/extend`, {
      method: 'POST',
      body: { days: Number(text(form, 'days')), reason: text(form, 'reason') },
    });
  } catch (error) {
    return failure(error, RULES);
  }
  refresh();
  return { success: 'Vigencia extendida. La persona recibió un aviso.' };
}
