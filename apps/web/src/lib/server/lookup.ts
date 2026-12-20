import 'server-only';
import type { Booking } from '@vtp/shared-types';
import { cookies } from 'next/headers';
import { ApiError, apiRequest } from './api';
import { isProduction } from './env';

/** The public booking lookup keeps its answer's inputs here, out of the address bar (ADR-168). */
export const LOOKUP_MINUTES = 30;
/** In production the `__Host-` prefix makes browsers accept it only as Secure, host-bound, path `/`. */
export const LOOKUP_COOKIE = isProduction ? '__Host-vtp_lookup' : 'vtp_lookup';

/**
 * httpOnly, and `strict`: it is never sent when the page is reached from another site (a WhatsApp
 * or e-mail link opens the empty form, not what the last person on this computer looked up).
 */
export const LOOKUP_COOKIE_OPTIONS = {
  httpOnly: true,
  secure: isProduction,
  sameSite: 'strict',
  path: '/',
  maxAge: LOOKUP_MINUTES * 60,
} as const;

/** The booking of the last lookup this browser made, or null (none, expired or no longer valid). */
export async function loadLookedUpBooking(): Promise<Booking | null> {
  const raw = (await cookies()).get(LOOKUP_COOKIE)?.value;
  if (!raw) return null;
  try {
    const { code, documentNumber } = JSON.parse(raw) as { code?: string; documentNumber?: string };
    if (!code || !documentNumber) return null;
    return await apiRequest<Booking>('/bookings/lookup', {
      method: 'POST',
      body: { code, documentNumber },
      auth: false,
    });
  } catch (error) {
    if (error instanceof ApiError && error.status >= 500) throw error;
    return null;
  }
}
