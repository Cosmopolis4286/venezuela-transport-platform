'use server';

import type {
  AuthResponse,
  OrganizationMembershipSummary,
  OtpChallengeResponse,
} from '@vtp/shared-types';
import { redirect } from 'next/navigation';
import type { FormState } from '@/lib/form-state';
import { safeNextPath } from '@/lib/form-state';
import { ApiError, apiRequest } from '@/lib/server/api';
import { claimGuest, guestAccessToken, startSession } from '@/lib/server/session';

const text = (form: FormData, name: string) => String(form.get(name) ?? '').trim();

function failure(error: unknown): FormState {
  if (error instanceof ApiError) {
    const fieldErrors = Object.fromEntries(error.details.map((d) => [d.field, d.message]));
    return { error: error.userMessage, fieldErrors };
  }
  return { error: 'No pudimos conectar con el servidor. Inténtalo de nuevo.' };
}

/**
 * Where a person lands after signing in when they did not come from a page: operators (members of
 * an organization) go to their portal, everyone else to their trips. They reach the rest from the menu.
 */
async function landingPath(form: FormData, response: AuthResponse): Promise<string> {
  const next = form.get('next');
  if (typeof next === 'string' && next) return safeNextPath(next);
  try {
    const organizations = await apiRequest<OrganizationMembershipSummary[]>('/me/organizations', {
      accessToken: response.tokens.accessToken,
    });
    return organizations.length > 0 ? '/portal' : '/portal/bookings';
  } catch {
    return '/portal';
  }
}

export async function loginWithPassword(_: FormState, form: FormData): Promise<FormState> {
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
      },
    });
  } catch (error) {
    return failure(error);
  }
  await claimGuest(guest, response);
  await startSession(response);
  redirect(await landingPath(form, response));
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
  redirect('/portal/bookings');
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
  redirect(await landingPath(form, response));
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
  redirect('/portal');
}
