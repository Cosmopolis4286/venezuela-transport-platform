'use server';

import {
  DEFAULT_ADVANCE_WEEKLY_PERCENT,
  DEFAULT_PAYMENT_GRACE_DAYS,
  MAX_DRIVER_LEVELS,
  MAX_LEVEL_COMMISSION_DISCOUNT,
  type ReplaceDriverLevelsRequest,
} from '@vtp/shared-types';
import { refresh } from 'next/cache';
import type { FormState } from '@/lib/form-state';
import { apiRequest } from '@/lib/server/api';
import { failure, text } from '@/lib/server/form-actions';

const MESSAGES = {
  VALIDATION_FAILED:
    'Revisa los datos: nombres y números válidos, los días de prórroga entre 0 y 30, el límite de adelanto hasta 10.000 y la parte del pago semanal entre 1 y 100.',
  DRIVER_LEVELS_INVALID: `La escalera no es válida: cada nivel debe pedir igual o más que el anterior, no puede dar un descuento menor, el primero no da descuento (máximo ${MAX_LEVEL_COMMISSION_DISCOUNT} puntos) y los nombres no se pueden repetir.`,
};

/** Settings and ladder of the independent drivers' levels (ADR-075). A row without name is dropped. */
export async function saveDriverLevels(_: FormState, form: FormData): Promise<FormState> {
  const financingEnabled = form.get('financingEnabled') === 'on';
  const levels: ReplaceDriverLevelsRequest['levels'] = [];
  for (let i = 0; i < MAX_DRIVER_LEVELS + 2; i++) {
    const name = text(form, `name:${i}`);
    if (!name) continue;
    const rating = text(form, `minRating:${i}`);
    const benefits = text(form, `benefits:${i}`);
    const id = text(form, `id:${i}`);
    levels.push({
      ...(id ? { id } : {}),
      name,
      minTrips: Number(text(form, `minTrips:${i}`) || 0),
      minMonths: Number(text(form, `minMonths:${i}`) || 0),
      minRating: rating ? Number(rating) : null,
      minRatedTrips: Number(text(form, `minRatedTrips:${i}`) || 0),
      benefits: benefits || null,
      commissionDiscount: Number(text(form, `commissionDiscount:${i}`) || 0).toFixed(2),
      advanceLimit: Number(text(form, `advanceLimit:${i}`) || 0).toFixed(2),
      financing: financingEnabled && form.get(`financing:${i}`) === 'on',
    });
  }
  const body: ReplaceDriverLevelsRequest = {
    settings: {
      punctualPayments: form.get('punctualPayments') === 'on',
      paymentGraceDays: Number(text(form, 'paymentGraceDays') || DEFAULT_PAYMENT_GRACE_DAYS),
      documentsUpToDate: form.get('documentsUpToDate') === 'on',
      advanceWeeklyPercent: Number(
        text(form, 'advanceWeeklyPercent') || DEFAULT_ADVANCE_WEEKLY_PERCENT,
      ),
      financingEnabled,
    },
    levels,
  };
  try {
    await apiRequest('/admin/driver-levels', { method: 'PUT', body });
  } catch (error) {
    return failure(error, MESSAGES);
  }
  refresh();
  return { success: 'Niveles guardados. Los conductores se reubican en unos minutos.' };
}
