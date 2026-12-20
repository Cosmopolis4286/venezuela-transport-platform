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
import { apiFetch, apiRequest } from './api';
import { cookieNames, sessionCookies } from './cookies';
import { isProduction } from './env';

/** Only callable from Server Actions and Route Handlers (where cookies can be written). */
export async function startSession(response: AuthResponse): Promise<void> {
  const jar = await cookies();
  for (const cookie of sessionCookies(response.tokens, isProduction)) {
    jar.set(cookie.name, cookie.value, cookie.options);
  }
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
