import 'server-only';
import { createHash } from 'node:crypto';
import {
  userHasPermission,
  type AuthResponse,
  type PlatformPermission,
  type UserProfile,
} from '@vtp/shared-types';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { ApiError, apiFetch, apiRequest } from './api';
import { cookieNames, sessionCookies } from './cookies';
import { isProduction } from './env';

/** Only callable from Server Actions and Route Handlers (where cookies can be written). */
export async function startSession(response: AuthResponse): Promise<void> {
  const jar = await cookies();
  for (const cookie of sessionCookies(response.tokens, isProduction)) {
    jar.set(cookie.name, cookie.value, cookie.options);
  }
}

/**
 * The access token of this browser's guest session (the web checkout buys as a guest), or null
 * when it is signed in as a person or has no session. Read it before signing in to an account, so
 * that account can take over the guest's bookings (`claimGuest`). An expired token is renewed first.
 */
export async function guestAccessToken(): Promise<string | null> {
  const jar = await cookies();
  const names = cookieNames(isProduction);
  let token = jar.get(names.access)?.value;
  const refreshToken = jar.get(names.refresh)?.value;
  if (!token && !refreshToken) return null;
  try {
    if (token) {
      try {
        return (await apiRequest<UserProfile>('/me', { accessToken: token })).guest ? token : null;
      } catch (error) {
        if (!(error instanceof ApiError) || error.status !== 401 || !refreshToken) return null;
      }
    }
    if (!refreshToken) return null;
    const renewed = await apiRequest<AuthResponse>('/auth/refresh', {
      method: 'POST',
      auth: false,
      body: { refreshToken },
    });
    token = renewed.tokens.accessToken;
    return renewed.user.guest ? token : null;
  } catch {
    return null;
  }
}

/** Moves the guest's bookings and payments to the account that just signed in; never blocks it. */
export async function claimGuest(guestToken: string | null, response: AuthResponse): Promise<void> {
  if (!guestToken || response.user.guest) return;
  await apiRequest('/me/claim-guest', {
    method: 'POST',
    accessToken: response.tokens.accessToken,
    body: { guestAccessToken: guestToken },
  }).catch(() => undefined);
}

export async function endSession(): Promise<void> {
  const jar = await cookies();
  const hasAccess = jar.get(cookieNames(isProduction).access);
  if (hasAccess) await apiRequest('/auth/logout', { method: 'POST' }).catch(() => undefined);
  for (const name of Object.values(cookieNames(isProduction))) jar.delete(name);
}

/**
 * The signed-in user (Data Access Layer); guests are sent to /login. Reads the session cookie, so callers must render inside
 * a <Suspense> boundary. Cached per browser for a short while to keep navigations instant, keyed
 * by the session: another account signed in on the same browser never gets this one's profile
 * (and with it, its platform role).
 */
export async function getCurrentUser(): Promise<UserProfile> {
  const jar = await cookies();
  const refreshToken = jar.get(cookieNames(isProduction).refresh)?.value;
  if (!refreshToken) redirect('/login');
  const user = await userOfSession(createHash('sha256').update(refreshToken).digest('hex'));
  // The web checkout buys with a guest session (ADR-034) in these same cookies. A guest has no
  // account, so the portal and admin areas are for signing in, never for opening.
  if (user.guest) redirect('/login');
  return user;
}

async function userOfSession(_session: string): Promise<UserProfile> {
  'use cache: private';
  return apiFetch<UserProfile>('/me');
}

export interface HeaderProfile {
  /** First name, else e-mail or phone; empty when the account has none of them. */
  name: string;
  initials: string;
  /** What identifies the account under the name: e-mail, else phone. */
  contact: string;
  verified: boolean;
  /** Platform staff: the menu also offers the administration. */
  staff: boolean;
}

/**
 * Who is signed in, for the public header: the name on the button, the data of the account menu.
 * null for a visitor or a guest buyer. Never redirects and never fails: a public page must open
 * with a stale session too. Reads the session cookie: render inside a <Suspense> boundary.
 */
export async function loadHeaderProfile(): Promise<HeaderProfile | null> {
  const jar = await cookies();
  if (!jar.get(cookieNames(isProduction).refresh)?.value) return null;
  try {
    const user = await apiRequest<UserProfile>('/me');
    if (user.guest) return null;
    const name = user.firstName?.trim() || user.email || user.phone || '';
    const initials =
      [user.firstName, user.lastName]
        .filter(Boolean)
        .map((part) => part![0])
        .join('')
        .toUpperCase() ||
      name[0]?.toUpperCase() ||
      '·';
    return {
      name,
      initials,
      contact: user.email ?? user.phone ?? '',
      verified: !!user.identityVerified,
      staff: !!user.platformRole,
    };
  } catch {
    return null;
  }
}

export async function requirePlatformStaff(): Promise<UserProfile> {
  const user = await getCurrentUser();
  if (!user.platformRole) redirect('/portal');
  return user;
}

/**
 * A platform page that needs `permission` (PLATFORM_ROLE_PERMISSIONS in shared-types): staff
 * without it go back to /admin with a notice. The API checks the same permission on every call.
 */
export async function requirePlatformPermission(
  permission: PlatformPermission,
): Promise<UserProfile> {
  const user = await requirePlatformStaff();
  if (!userHasPermission(user, permission)) redirect('/admin?denied=1');
  return user;
}
