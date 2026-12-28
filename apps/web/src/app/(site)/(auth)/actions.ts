'use server';

import type { AuthResponse, OtpChallengeResponse, PasskeyOptionsResponse } from '@vtp/shared-types';
import { redirect } from 'next/navigation';
import type { FormState } from '@/lib/form-state';
import { safeNextPath } from '@/lib/form-state';
import { ApiError, apiRequest } from '@/lib/server/api';
import { loginProblemMessage } from '@/lib/login-hints';
import { claimGuest, endSession, guestAccessToken, startSession } from '@/lib/server/session';

const text = (form: FormData, name: string) => String(form.get(name) ?? '').trim();

function failure(error: unknown): FormState {
  if (error instanceof ApiError) {
    const fieldErrors = Object.fromEntries(error.details.map((d) => [d.field, d.message]));
    return { error: error.userMessage, fieldErrors };
  }
  return { error: 'No pudimos conectar con el servidor. Inténtalo de nuevo.' };
}

/** Where a fresh session goes: straight on, or first to the second-factor code (ADR-352). */
function afterSignIn(response: AuthResponse, next: string): string {
  return response.mfaRequired ? `/login/mfa?next=${encodeURIComponent(next)}` : next;
}

export interface PasswordState extends FormState {
  /** The failure suggests signing in with a code instead (a lockout or few attempts left). */
  suggestCode?: boolean;
  /** The sign-in is locked: seconds until the next try (the form counts them down). */
  lockedForSeconds?: number;
  /** After several wrong passwords the next attempt needs the captcha (ADR-354). */
  captchaRequired?: boolean;
}

export async function loginWithPassword(_: FormState, form: FormData): Promise<PasswordState> {
  let response: AuthResponse;
  // A guest who bought on this browser keeps those bookings when they sign in to their account.
  const guest = await guestAccessToken();
  try {
    response = await apiRequest<AuthResponse>('/auth/login', {
      method: 'POST',
      auth: false,
      body: {
        email: text(form, 'email'),
        password: String(form.get('password') ?? ''),
        client: 'web',
        captchaToken: text(form, 'cf-turnstile-response') || undefined,
      },
    });
  } catch (error) {
    if (error instanceof ApiError) {
      const base = failure(error);
      const error_ = loginProblemMessage(error, base.error ?? '');
      return {
        ...base,
        error: error_,
        suggestCode: error_ !== base.error,
        lockedForSeconds: error.status === 429 ? error.retryAfterSeconds : undefined,
        captchaRequired: error.reason === 'CAPTCHA_REQUIRED',
      };
    }
    return failure(error);
  }
  await claimGuest(guest, response);
  await startSession(response);
  redirect(afterSignIn(response, safeNextPath(form.get('next'))));
}

export async function register(_: FormState, form: FormData): Promise<FormState> {
  let response: AuthResponse;
  const guest = await guestAccessToken();
  try {
    response = await apiRequest<AuthResponse>('/auth/register', {
      method: 'POST',
      auth: false,
      body: {
        email: text(form, 'email'),
        password: String(form.get('password') ?? ''),
        firstName: text(form, 'firstName'),
        lastName: text(form, 'lastName'),
        client: 'web',
        acceptTerms: form.get('acceptTerms') === 'on',
      },
    });
  } catch (error) {
    return failure(error);
  }
  await claimGuest(guest, response);
  await startSession(response);
  redirect(afterSignIn(response, '/portal'));
}

export interface CodeState extends FormState {
  challenge?: OtpChallengeResponse;
}

/** Step 1 of code sign-in: sends the code; step 2 posts the code with the challenge id. */
export async function signInWithCode(state: CodeState, form: FormData): Promise<CodeState> {
  // "Resend" posts the same form with `resend`: ask for a new code to the same destination.
  const challengeId = form.get('resend') ? '' : text(form, 'challengeId');
  if (!challengeId) {
    try {
      const challenge = await apiRequest<OtpChallengeResponse>('/auth/otp/request', {
        method: 'POST',
        auth: false,
        body: { channel: text(form, 'channel'), destination: text(form, 'destination') },
      });
      return { challenge };
    } catch (error) {
      return failure(error);
    }
  }

  let response: AuthResponse;
  const guest = await guestAccessToken();
  try {
    response = await apiRequest<AuthResponse>('/auth/otp/verify', {
      method: 'POST',
      auth: false,
      body: { challengeId, code: text(form, 'code'), client: 'web', acceptTerms: true },
    });
  } catch (error) {
    // Stay on the code step so the user can retry or ask for a new code.
    return { ...failure(error), challenge: state.challenge };
  }
  await claimGuest(guest, response);
  await startSession(response);
  redirect(afterSignIn(response, safeNextPath(form.get('next'))));
}

export interface ResetState extends FormState {
  challenge?: OtpChallengeResponse;
}

/**
 * Forgotten password, step 1: e-mails a code (the API answers the same for unknown e-mails).
 * Step 2: the code and the new password; signs in.
 */
export async function resetPassword(state: ResetState, form: FormData): Promise<ResetState> {
  const challengeId = text(form, 'challengeId');
  if (!challengeId) {
    try {
      const challenge = await apiRequest<OtpChallengeResponse>('/auth/password/forgot', {
        method: 'POST',
        auth: false,
        body: { email: text(form, 'email') },
      });
      return { challenge };
    } catch (error) {
      return failure(error);
    }
  }
  const password = String(form.get('password') ?? '');
  if (password !== String(form.get('confirm') ?? '')) {
    return { error: 'Las contraseñas no coinciden.', challenge: state.challenge };
  }
  let response: AuthResponse;
  try {
    response = await apiRequest<AuthResponse>('/auth/password/reset', {
      method: 'POST',
      auth: false,
      body: { challengeId, code: text(form, 'code'), password, client: 'web' },
    });
  } catch (error) {
    return { ...failure(error), challenge: state.challenge };
  }
  await startSession(response);
  redirect(afterSignIn(response, '/portal'));
}

/** The second step of sign-in: unlocks this session with a code from the app or a recovery code. */
export async function verifyMfa(_: FormState, form: FormData): Promise<FormState> {
  try {
    await apiRequest('/me/mfa/verify', { method: 'POST', body: { code: text(form, 'code') } });
  } catch (error) {
    return failure(error);
  }
  redirect(safeNextPath(form.get('next')));
}

/** Gives up on the second step: closes the half-open session. */
export async function signOutFromMfa(): Promise<void> {
  await endSession();
  redirect('/login');
}

export type PasskeyStart =
  | { ok: true; challengeId: string; options: PasskeyOptionsResponse['options'] }
  | { ok: false; error: string };

/** Passkey sign-in, step 1: the options the browser needs (ADR-357). */
export async function passkeySignInOptions(): Promise<PasskeyStart> {
  try {
    const { challengeId, options } = await apiRequest<PasskeyOptionsResponse>(
      '/auth/passkey/options',
      { method: 'POST', auth: false },
    );
    return { ok: true, challengeId, options };
  } catch (error) {
    return { ok: false, error: failure(error).error ?? 'No pudimos empezar.' };
  }
}

/** Step 2: the browser's answer; signs in and goes on to `next`. */
export async function passkeySignIn(
  challengeId: string,
  response: Record<string, unknown>,
  next: string,
): Promise<{ error: string }> {
  let result: AuthResponse;
  const guest = await guestAccessToken();
  try {
    result = await apiRequest<AuthResponse>('/auth/passkey/verify', {
      method: 'POST',
      auth: false,
      body: { challengeId, response, client: 'web' },
    });
  } catch (error) {
    return { error: failure(error).error ?? 'No pudimos verificar la llave de acceso.' };
  }
  await claimGuest(guest, result);
  await startSession(result);
  redirect(afterSignIn(result, safeNextPath(next)));
}
