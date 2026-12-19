'use server';

import { BLOCK_REASON_MAX, BLOCK_REASON_MIN } from '@vtp/shared-types';
import { refresh } from 'next/cache';
import type { FormState } from '@/lib/form-state';
import { apiRequest } from '@/lib/server/api';
import { failure, text } from '@/lib/server/form-actions';

const MESSAGES = {
  VALIDATION_FAILED: `Escribe el motivo (de ${BLOCK_REASON_MIN} a ${BLOCK_REASON_MAX} letras).`,
  NOT_FOUND: 'La cuenta ya no existe.',
  ACCOUNT_NOT_BLOCKABLE:
    'Esa cuenta no se puede bloquear: es del personal, es la tuya o fue borrada.',
  PLATFORM_ROLE_NOT_ASSIGNABLE:
    'No puedes cambiar ese rol: la cuenta es la tuya, es un invitado, está bloqueada o fue borrada.',
};

/** Gives, changes or takes away a platform role (ADR-144); only admins, never on yourself. */
export async function setPlatformRole(_: FormState, form: FormData): Promise<FormState> {
  const role = text(form, 'role');
  try {
    await apiRequest(`/admin/accounts/${encodeURIComponent(text(form, 'userId'))}/platform-role`, {
      method: 'PUT',
      body: { role: role || null },
    });
  } catch (error) {
    return failure(error, {
      ...MESSAGES,
      VALIDATION_FAILED: 'Elige un rol de la lista.',
    });
  }
  refresh();
  return { success: role ? 'Rol guardado. Rige desde ya.' : 'Rol retirado. Rige desde ya.' };
}

/** Blocks an account that abuses the service, with the reason (ADR-078). */
export async function blockAccount(_: FormState, form: FormData): Promise<FormState> {
  try {
    await apiRequest(`/admin/accounts/${encodeURIComponent(text(form, 'userId'))}/block`, {
      method: 'POST',
      body: { reason: text(form, 'reason') },
    });
  } catch (error) {
    return failure(error, MESSAGES);
  }
  refresh();
  return {
    success:
      'Cuenta bloqueada: se cerraron sus sesiones y se retiraron los pedidos que nadie había tomado.',
  };
}

export async function unblockAccount(_: FormState, form: FormData): Promise<FormState> {
  try {
    await apiRequest(`/admin/accounts/${encodeURIComponent(text(form, 'userId'))}/unblock`, {
      method: 'POST',
    });
  } catch (error) {
    return failure(error, MESSAGES);
  }
  refresh();
  return { success: 'Cuenta desbloqueada: la persona puede volver a entrar.' };
}
