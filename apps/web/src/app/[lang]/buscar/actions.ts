'use server';

import type { SearchAlert } from '@vtp/shared-types';
import { MESSAGES } from '@/i18n/messages';
import type { FormState } from '@/lib/form-state';
import { apiRequest } from '@/lib/server/api';
import { formLocale } from '@/lib/server/checkout';
import { failure, text } from '@/lib/server/form-actions';

/** "Avísame cuando haya salidas" on an empty search (ADR-177): signed-in accounts only. */
export async function followSearch(_state: FormState, form: FormData): Promise<FormState> {
  const t = MESSAGES[formLocale(form)].results;
  try {
    await apiRequest<SearchAlert[]>('/me/search-alerts', {
      method: 'POST',
      body: {
        fromStopId: text(form, 'fromStopId'),
        toStopId: text(form, 'toStopId'),
        date: text(form, 'date'),
      },
    });
  } catch (error) {
    return failure(error);
  }
  return { success: t.followDone };
}
