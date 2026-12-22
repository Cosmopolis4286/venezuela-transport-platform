'use server';

import type { NotificationCategory, OtpChallengeResponse, OtpChannel } from '@vtp/shared-types';
import { refresh } from 'next/cache';
import type { FormState } from '@/lib/form-state';
import { apiRequest } from '@/lib/server/api';
import { failure, text } from '@/lib/server/form-actions';

// Every action calls the API with the caller's session; the API authorizes each request.

/** Saves the name (the only profile data a person edits; contacts are verified with a code). */
export async function updateProfile(_: FormState, form: FormData): Promise<FormState> {
  try {
    await apiRequest('/me', {
      method: 'PATCH',
      body: { firstName: text(form, 'firstName'), lastName: text(form, 'lastName') },
    });
  } catch (error) {
    return failure(error, { VALIDATION_FAILED: 'Escribe tu nombre y tu apellido.' });
  }
  refresh();
  return { success: 'Guardamos tu nombre.' };
}

export type ContactChallenge =
  { ok: true; challengeId: string; hint: string; resendAt: string } | { ok: false; error: string };

/** Sends a code to an e-mail or phone to add it to the account or verify it. */
export async function requestContactCode(
  channel: OtpChannel,
  destination: string,
): Promise<ContactChallenge> {
  try {
    const challenge = await apiRequest<OtpChallengeResponse>('/me/contact-verification/request', {
      method: 'POST',
      body: { channel, destination: destination.trim() },
    });
    return {
      ok: true,
      challengeId: challenge.challengeId,
      hint: challenge.destinationHint,
      resendAt: challenge.resendAvailableAt,
    };
  } catch (error) {
    return {
      ok: false,
      error: failure(error, { VALIDATION_FAILED: 'Revisa el dato: no parece válido.' }).error ?? '',
    };
  }
}

/** Checks the code and marks the contact as verified. */
export async function confirmContactCode(
  challengeId: string,
  code: string,
): Promise<{ ok: boolean; error?: string }> {
  try {
    await apiRequest('/me/contact-verification/confirm', {
      method: 'POST',
      body: { challengeId, code: code.trim() },
    });
  } catch (error) {
    return {
      ok: false,
      error:
        failure(error, { OTP_INVALID: 'El código no es correcto o ya venció. Pide otro.' }).error ??
        '',
    };
  }
  refresh();
  return { ok: true };
}

/** Changes the password and signs out the other devices. */
export async function changePassword(_: FormState, form: FormData): Promise<FormState> {
  const next = String(form.get('newPassword') ?? '');
  if (next !== String(form.get('confirmPassword') ?? '')) {
    return { error: 'Las contraseñas nuevas no coinciden.' };
  }
  try {
    const result = await apiRequest<{ closedSessions: number }>('/me/password', {
      method: 'PUT',
      body: {
        currentPassword: String(form.get('currentPassword') ?? '') || undefined,
        newPassword: next,
      },
    });
    refresh();
    return {
      success:
        result.closedSessions > 0
          ? `Contraseña actualizada. Cerramos ${result.closedSessions} sesión(es) en otros dispositivos.`
          : 'Contraseña actualizada.',
    };
  } catch (error) {
    return failure(error, {
      VALIDATION_FAILED: 'La nueva contraseña debe tener al menos 10 caracteres.',
      CONFLICT: 'La contraseña actual no es correcta.',
    });
  }
}

export async function closeSession(_: FormState, form: FormData): Promise<FormState> {
  try {
    await apiRequest(`/me/sessions/${encodeURIComponent(text(form, 'id'))}`, {
      method: 'DELETE',
    });
  } catch (error) {
    return failure(error);
  }
  refresh();
  return { success: 'Cerramos esa sesión.' };
}

export async function closeOtherSessions(): Promise<FormState> {
  try {
    const { closedSessions } = await apiRequest<{ closedSessions: number }>(
      '/me/sessions/close-others',
      { method: 'POST' },
    );
    refresh();
    return {
      success:
        closedSessions > 0
          ? `Cerramos ${closedSessions} sesión(es) en otros dispositivos.`
          : 'No había otras sesiones abiertas.',
    };
  } catch (error) {
    return failure(error);
  }
}

/** One switch of the notification preferences. */
export async function setNoticePreference(
  category: NotificationCategory,
  channel: 'push' | 'email',
  enabled: boolean,
): Promise<{ ok: boolean }> {
  try {
    await apiRequest('/me/notification-preferences', {
      method: 'PUT',
      body: { category, channel, enabled },
    });
    return { ok: true };
  } catch {
    return { ok: false };
  }
}

/** Stores the authenticated user's private profile photo. */
export async function uploadProfilePhoto(_: FormState, form: FormData): Promise<FormState> {
  const file = form.get('file');
  if (!(file instanceof File) || file.size === 0)
    return { error: 'Selecciona una foto JPG o PNG.' };
  if (file.size > 10 * 1024 * 1024) return { error: 'La foto no puede superar 10 MB.' };
  const upload = new FormData();
  upload.append('file', file, file.name);
  try {
    await apiRequest('/me/profile-photo', { method: 'PUT', body: upload });
  } catch (error) {
    return failure(error, {
      VALIDATION_FAILED: 'La imagen debe ser JPG o PNG.',
      PAYLOAD_TOO_LARGE: 'La foto supera el tamaño permitido.',
    });
  }
  refresh();
  return { success: 'Foto de perfil actualizada.' };
}

/** Removes the current profile photo. */
export async function removeProfilePhoto(_: FormState, _form: FormData): Promise<FormState> {
  try {
    await apiRequest('/me/profile-photo', { method: 'DELETE' });
  } catch (error) {
    return failure(error);
  }
  refresh();
  return { success: 'Foto de perfil eliminada.' };
}
