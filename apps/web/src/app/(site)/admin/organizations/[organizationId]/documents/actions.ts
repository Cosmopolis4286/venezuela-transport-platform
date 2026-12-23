'use server';

import { refresh } from 'next/cache';
import type { FormState } from '@/lib/form-state';
import { apiRequest } from '@/lib/server/api';
import { failure, text } from '@/lib/server/form-actions';

export async function reviewOrganizationDocument(_: FormState, form: FormData): Promise<FormState> {
  try {
    await apiRequest(
      `/admin/organizations/${encodeURIComponent(text(form, 'organizationId'))}/documents/${encodeURIComponent(text(form, 'documentId'))}/review`,
      {
        method: 'POST',
        body: { decision: text(form, 'decision'), reason: text(form, 'reason') || undefined },
      },
    );
  } catch (error) {
    return failure(error, { VALIDATION_FAILED: 'Para rechazar, escribe el motivo.' });
  }
  refresh();
  return { success: 'Decisión registrada.' };
}
