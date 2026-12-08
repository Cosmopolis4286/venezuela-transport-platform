'use server';

import { refresh } from 'next/cache';
import type { LowFareSettings } from '@vtp/shared-types';
import type { FormState } from '@/lib/form-state';
import { apiRequest } from '@/lib/server/api';
import { failure, text } from '@/lib/server/form-actions';

const MESSAGES = {
  VALIDATION_FAILED:
    'Revisa los números: porcentaje entre 10 y 90, viajes mínimos entre 3 y 50, días entre 7 y 90.',
};

/** Thresholds of the low-fare detector (ADR-080). */
export async function saveLowFareSettings(_: FormState, form: FormData): Promise<FormState> {
  const body: LowFareSettings = {
    ratioPercent: Number(text(form, 'ratioPercent')),
    minRides: Number(text(form, 'minRides')),
    windowDays: Number(text(form, 'windowDays')),
  };
  try {
    await apiRequest('/admin/taxi/low-fares/settings', { method: 'PUT', body });
  } catch (error) {
    return failure(error, MESSAGES);
  }
  refresh();
  return { success: 'Guardado. La lista ya usa estos valores.' };
}
