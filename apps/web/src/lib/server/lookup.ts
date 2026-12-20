import 'server-only';
import type { Booking } from '@vtp/shared-types';
import { cookies } from 'next/headers';
import { ApiError, apiRequest } from './api';

/** The public booking lookup keeps its answer's inputs here, out of the address bar (ADR-168). */
export const LOOKUP_COOKIE = 'vtp_lookup';
export const LOOKUP_MINUTES = 30;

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
