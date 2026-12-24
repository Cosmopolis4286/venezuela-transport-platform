'use server';

import { MANUAL_RATE_CURRENCIES, type ReplaceExchangeRatesRequest } from '@vtp/shared-types';
import { refresh } from 'next/cache';
import type { FormState } from '@/lib/form-state';
import { apiRequest } from '@/lib/server/api';
import { failure, text } from '@/lib/server/form-actions';

// The API restricts this route to platform staff with `finance.manage`.

/** The platform's own rates, for packs. Empty fields remove that currency's rate. */
export async function savePlatformRates(_: FormState, form: FormData): Promise<FormState> {
  const rates: ReplaceExchangeRatesRequest['rates'] = MANUAL_RATE_CURRENCIES.flatMap((currency) => {
    const unitsPerUsd = text(form, `rate:${currency}`).replace(',', '.');
    return unitsPerUsd ? [{ currency, unitsPerUsd }] : [];
  });
  try {
    await apiRequest('/admin/exchange-rates', { method: 'PUT', body: { rates } });
  } catch (error) {
    return failure(error, {
      VALIDATION_FAILED: 'Revisa las tasas: números mayores que cero, con hasta cuatro decimales.',
    });
  }
  refresh();
  return { success: 'Tasas de la plataforma guardadas.' };
}
