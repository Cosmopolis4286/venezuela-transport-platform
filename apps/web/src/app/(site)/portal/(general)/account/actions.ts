'use server';

import type {
  MfaRecoveryCodesResponse,
  MfaSetupResponse,
  PasskeyOptionsResponse,
  NotificationCategory,
  OtpChallengeResponse,
  OtpChannel,
} from '@vtp/shared-types';
import { refresh } from 'next/cache';
import type { FormState } from '@/lib/form-state';
import { apiRequest } from '@/lib/server/api';
import { failure, text } from '@/lib/server/form-actions';

// Every action calls the API with the caller's session; the API authorizes each request.

/** Fills in the name once, if the account has none; afterwards the API refuses to change it. */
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

const minutes = (value: string): number | null => {
  const match = /^(\d{2}):(\d{2})$/.exec(value);
  if (!match) return null;
  const total = Number(match[1]) * 60 + Number(match[2]);
  return Number(match[1]) < 24 && Number(match[2]) < 60 ? total : null;
};

/** The window of the day when the phone gets notices without sound (ADR-212). */
export async function saveQuietHours(_: FormState, form: FormData): Promise<FormState> {
  const startMinute = minutes(text(form, 'from'));
  const endMinute = minutes(text(form, 'to'));
  if (startMinute === null || endMinute === null)
    return { error: 'Elige la hora de inicio y la de fin.' };
  if (startMinute === endMinute)
    return { error: 'El inicio y el fin no pueden ser la misma hora.' };
  try {
    await apiRequest('/me/quiet-hours', { method: 'PUT', body: { startMinute, endMinute } });
  } catch (error) {
    return failure(error);
  }
  refresh();
  return { success: 'Guardamos tus horas de silencio.' };
}

export async function clearQuietHours(): Promise<FormState> {
  try {
    await apiRequest('/me/quiet-hours', { method: 'DELETE' });
  } catch (error) {
    return failure(error);
  }
  refresh();
  return { success: 'Quitamos tus horas de silencio.' };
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

export interface MfaState extends FormState {
  /** The secret to scan, between «Activar» and the first code. */
  setup?: MfaSetupResponse;
  /** Shown once, right after turning it on or asking for new ones. */
  recoveryCodes?: string[];
}

/** Two-step verification (ADR-352), step 1: a new secret to put in the authenticator app. */
export async function startMfa(): Promise<MfaState> {
  try {
    return { setup: await apiRequest<MfaSetupResponse>('/me/mfa/setup', { method: 'POST' }) };
  } catch (error) {
    return failure(error, {
      SERVICE_UNAVAILABLE: 'La verificación en dos pasos no está disponible todavía.',
    });
  }
}

/** Step 2: the first code from the app turns it on and returns the recovery codes. */
export async function enableMfa(state: MfaState, form: FormData): Promise<MfaState> {
  try {
    const { recoveryCodes } = await apiRequest<MfaRecoveryCodesResponse>('/me/mfa/enable', {
      method: 'POST',
      body: { code: text(form, 'code') },
    });
    // No refresh here: the card must stay on screen to show the codes; it refreshes when closed.
    return { recoveryCodes };
  } catch (error) {
    return { ...failure(error), setup: state.setup };
  }
}

/** New recovery codes (the old ones stop working); needs a current code. */
export async function renewMfaCodes(_: MfaState, form: FormData): Promise<MfaState> {
  try {
    const { recoveryCodes } = await apiRequest<MfaRecoveryCodesResponse>('/me/mfa/recovery-codes', {
      method: 'POST',
      body: { code: text(form, 'code') },
    });
    refresh();
    return { recoveryCodes };
  } catch (error) {
    return failure(error);
  }
}

export async function disableMfa(_: MfaState, form: FormData): Promise<MfaState> {
  try {
    await apiRequest('/me/mfa/disable', { method: 'POST', body: { code: text(form, 'code') } });
  } catch (error) {
    return failure(error);
  }
  refresh();
  return { success: 'Desactivamos la verificación en dos pasos.' };
}

export type PasskeyRegistration =
  | { ok: true; challengeId: string; options: PasskeyOptionsResponse['options'] }
  | { ok: false; error: string };

/** Adding a passkey, step 1: the options the browser needs to create it (ADR-355). */
export async function passkeyRegistrationOptions(): Promise<PasskeyRegistration> {
  try {
    const { challengeId, options } = await apiRequest<PasskeyOptionsResponse>(
      '/me/passkeys/options',
      { method: 'POST' },
    );
    return { ok: true, challengeId, options };
  } catch (error) {
    return {
      ok: false,
      error:
        failure(error, {
          SERVICE_UNAVAILABLE: 'Las llaves de acceso no están disponibles todavía.',
        }).error ?? 'No pudimos empezar.',
    };
  }
}

/** Step 2: saves what the browser created. */
export async function savePasskey(
  challengeId: string,
  response: Record<string, unknown>,
  name: string,
): Promise<{ error?: string }> {
  try {
    await apiRequest('/me/passkeys', { method: 'POST', body: { challengeId, response, name } });
  } catch (error) {
    return { error: failure(error).error ?? 'No pudimos guardar la llave de acceso.' };
  }
  refresh();
  return {};
}

export async function removePasskey(_: FormState, form: FormData): Promise<FormState> {
  try {
    await apiRequest(`/me/passkeys/${encodeURIComponent(text(form, 'id'))}`, { method: 'DELETE' });
  } catch (error) {
    return failure(error);
  }
  refresh();
  return { success: 'Quitamos la llave de acceso.' };
}
