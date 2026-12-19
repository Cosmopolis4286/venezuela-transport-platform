'use server';

import { BLOCK_REASON_MAX, BLOCK_REASON_MIN } from '@vtp/shared-types';
import { refresh } from 'next/cache';
import { redirect } from 'next/navigation';
import type { FormState } from '@/lib/form-state';
import { apiRequest } from '@/lib/server/api';
import { failure, text } from '@/lib/server/form-actions';

const MESSAGES = {
  VALIDATION_FAILED: `Escribe el motivo (de ${BLOCK_REASON_MIN} a ${BLOCK_REASON_MAX} letras).`,
  NOT_FOUND: 'La cuenta ya no existe.',
  ACCOUNT_NOT_BLOCKABLE:
    'Esa cuenta no se puede bloquear: es del personal, es la tuya o fue borrada.',
  ACCOUNT_NOT_EDITABLE:
    'Esa cuenta no se puede editar ni borrar: es la tuya, es del personal (quítale el rol antes) o ya no existe.',
  ACCOUNT_CONTACT_REQUIRED: 'La cuenta necesita al menos un correo o un teléfono.',
  CONTACT_TAKEN: 'Ese correo o teléfono ya pertenece a otra cuenta.',
  PLATFORM_ROLE_NOT_ASSIGNABLE:
    'No puedes cambiar ese rol: la cuenta es la tuya, es un invitado, está bloqueada o fue borrada.',
};

/** Gives, changes or takes away a platform role (ADR-147); only admins, never on yourself. */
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

const FIELDS_MESSAGE =
  'Revisa los datos: nombre y apellido son obligatorios, el correo y el teléfono deben ser válidos y la contraseña (si la pones) tiene al menos 10 caracteres.';

const optional = (form: FormData, name: string) => text(form, name) || null;

/** Creates an account (ADR-152); without a password the person signs in with a code. */
export async function createAccount(_: FormState, form: FormData): Promise<FormState> {
  let userId: string;
  try {
    const created = await apiRequest<{ userId: string }>('/admin/accounts', {
      method: 'POST',
      body: {
        firstName: text(form, 'firstName'),
        lastName: text(form, 'lastName'),
        email: optional(form, 'email'),
        phone: optional(form, 'phone'),
        password: optional(form, 'password'),
      },
    });
    userId = created.userId;
  } catch (error) {
    return failure(error, { ...MESSAGES, VALIDATION_FAILED: FIELDS_MESSAGE });
  }
  redirect(`/admin/accounts/${userId}`);
}

/** Edits name and contacts; a changed contact signs the person out (ADR-152). */
export async function updateAccount(_: FormState, form: FormData): Promise<FormState> {
  try {
    await apiRequest(`/admin/accounts/${encodeURIComponent(text(form, 'userId'))}`, {
      method: 'PATCH',
      body: {
        firstName: text(form, 'firstName'),
        lastName: text(form, 'lastName'),
        email: optional(form, 'email'),
        phone: optional(form, 'phone'),
      },
    });
  } catch (error) {
    return failure(error, { ...MESSAGES, VALIDATION_FAILED: FIELDS_MESSAGE });
  }
  refresh();
  return { success: 'Datos guardados.' };
}

export async function closeAccountSessions(_: FormState, form: FormData): Promise<FormState> {
  try {
    await apiRequest(`/admin/accounts/${encodeURIComponent(text(form, 'userId'))}/close-sessions`, {
      method: 'POST',
    });
  } catch (error) {
    return failure(error, MESSAGES);
  }
  refresh();
  return { success: 'Sesiones cerradas: tendrá que volver a entrar.' };
}

/** Deletes (anonymizes) an account; refused while it has trips, refunds or owns a company. */
export async function deleteAccount(_: FormState, form: FormData): Promise<FormState> {
  if (text(form, 'confirm') !== 'BORRAR') {
    return { error: 'Escribe BORRAR para confirmar.' };
  }
  try {
    await apiRequest(`/admin/accounts/${encodeURIComponent(text(form, 'userId'))}`, {
      method: 'DELETE',
    });
  } catch (error) {
    return failure(error, MESSAGES);
  }
  redirect('/admin/accounts');
}
