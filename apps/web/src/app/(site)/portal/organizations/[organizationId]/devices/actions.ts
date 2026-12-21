'use server';

import { refresh } from 'next/cache';
import type { FormState } from '@/lib/form-state';
import { apiRequest } from '@/lib/server/api';
import { failure, text } from '@/lib/server/form-actions';

/** The line approves or revokes a phone that scans tickets (ADR-192). */
export async function decideDevice(_: FormState, form: FormData): Promise<FormState> {
  const decision = text(form, 'decision') === 'revoke' ? 'revoke' : 'approve';
  try {
    await apiRequest(
      `/organizations/${encodeURIComponent(text(form, 'organizationId'))}/field-devices/${encodeURIComponent(text(form, 'deviceId'))}/decision`,
      { method: 'POST', body: { decision } },
    );
  } catch (error) {
    return failure(error, {
      CONFLICT: 'Ese teléfono ya tiene ese estado.',
      NOT_FOUND: 'No encontramos ese teléfono.',
    });
  }
  refresh();
  return { success: decision === 'approve' ? 'Teléfono aprobado.' : 'Teléfono revocado.' };
}
