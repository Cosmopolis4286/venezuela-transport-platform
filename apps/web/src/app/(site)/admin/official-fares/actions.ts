'use server';

import { refresh } from 'next/cache';
import type { FormState } from '@/lib/form-state';
import { apiRequest } from '@/lib/server/api';
import { failure, text } from '@/lib/server/form-actions';

// The API restricts these routes to platform admins (`zones.manage`, ADR-060).

/** Sets (or replaces) the official fare of a stretch for a vehicle type, in US$. */
export async function setOfficialFare(_: FormState, form: FormData): Promise<FormState> {
  try {
    await apiRequest('/admin/official-fares', {
      method: 'PUT',
      body: {
        stopIds: [text(form, 'stopA'), text(form, 'stopB')],
        mode: text(form, 'mode'),
        amount: text(form, 'amount').replace(',', '.'),
        note: text(form, 'note') || undefined,
      },
    });
  } catch (error) {
    return failure(error, {
      VALIDATION_FAILED:
        'Revisa la tarifa: dos paradas distintas, un monto mayor que cero (hasta 2 decimales) y una nota corta.',
    });
  }
  refresh();
  return { success: 'Tarifa oficial guardada.' };
}

export async function removeOfficialFare(_: FormState, form: FormData): Promise<FormState> {
  try {
    await apiRequest(`/admin/official-fares/${encodeURIComponent(text(form, 'fareId'))}`, {
      method: 'DELETE',
    });
  } catch (error) {
    return failure(error);
  }
  refresh();
  return { success: 'Tarifa oficial quitada.' };
}
