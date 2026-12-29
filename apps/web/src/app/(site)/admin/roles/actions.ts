'use server';

import { PLATFORM_PERMISSIONS, type PlatformPermission } from '@vtp/shared-types';
import { refresh } from 'next/cache';
import type { FormState } from '@/lib/form-state';
import { apiRequest } from '@/lib/server/api';
import { failure, text } from '@/lib/server/form-actions';

/** Saves what a role may do (ADR-154); only admins, never the admin role itself. */
export async function saveRolePermissions(_: FormState, form: FormData): Promise<FormState> {
  const chosen = new Set(form.getAll('permission').map(String));
  const permissions: PlatformPermission[] = PLATFORM_PERMISSIONS.filter((p) => chosen.has(p));
  try {
    await apiRequest(`/admin/platform-roles/${encodeURIComponent(text(form, 'role'))}`, {
      method: 'PUT',
      body: { permissions },
    });
  } catch (error) {
    return failure(error);
  }
  refresh();
  return { success: 'Permisos guardados. Rigen desde ya.' };
}

/** Turns «two-step verification is required for staff» on or off (ADR-367). */
export async function setStaffMfaRequired(_: FormState, form: FormData): Promise<FormState> {
  const mfaRequired = text(form, 'required') === 'yes';
  try {
    await apiRequest('/admin/staff-security', { method: 'PUT', body: { mfaRequired } });
  } catch (error) {
    return failure(error);
  }
  refresh();
  return {
    success: mfaRequired
      ? 'Ahora el personal debe usar la verificación en dos pasos.'
      : 'Ya no se exige la verificación en dos pasos al personal.',
  };
}
