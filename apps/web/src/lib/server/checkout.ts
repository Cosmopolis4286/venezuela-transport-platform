import 'server-only';
import {
  apiErrorText,
  localeFromSegment,
  DEFAULT_LOCALE,
  type AuthResponse,
  type BcvRate,
  type Booking,
  type BookingLive,
  type CancellationQuote,
  type Locale,
  type AvailablePaymentMethods,
  type PaymentMethod,
  type PaymentOption,
  type MyProblemReport,
  type TripAvailability,
  type UserProfile,
  type VesRate,
} from '@vtp/shared-types';
import { cookies } from 'next/headers';
import type { FormState } from '../form-state';
import { ApiError, apiRequest } from './api';
import { cookieNames, needsRefresh } from './cookies';
import { isProduction } from './env';
import { endSession, startSession } from './session';

/** The language of a form: the page puts its `[lang]` segment in a hidden field. */
export function formLocale(form: FormData): Locale {
  return localeFromSegment(String(form.get('lang') ?? '')) ?? DEFAULT_LOCALE;
}

/** Whether this browser already has a session (a guest's or an account's). */
export async function hasSession(): Promise<boolean> {
  return Boolean((await cookies()).get(cookieNames(isProduction).refresh)?.value);
}

/**
 * A session to buy with (Server Actions only: they write cookies). Reuses the browser's own,
 * renewing it when its access token is about to expire; without one, a guest is created (ADR-034)
 * once the person accepted the Terms and the Privacy Policy. Returns false when they must still
 * accept them.
 */
export async function ensureBuyerSession(acceptedTerms: boolean): Promise<boolean> {
  const jar = await cookies();
  const names = cookieNames(isProduction);
  const refreshToken = jar.get(names.refresh)?.value;
  if (refreshToken) {
    if (!needsRefresh(jar.get(names.access)?.value, jar.get(names.accessExpiry)?.value)) {
      return true;
    }
    try {
      const renewed = await apiRequest<AuthResponse>('/auth/refresh', {
        method: 'POST',
        body: { refreshToken },
        auth: false,
      });
      await startSession(renewed);
      return true;
    } catch (error) {
      // A revoked or expired session: forget it and buy as a new guest below.
      if (!(error instanceof ApiError) || error.status >= 500) throw error;
      await endSession();
    }
  }
  if (!acceptedTerms) return false;
  await startSession(
    await apiRequest<AuthResponse>('/auth/guest', {
      method: 'POST',
      body: { client: 'web', acceptTerms: true },
      auth: false,
    }),
  );
  return true;
}

/** An API error as form state, in the visitor's language (public pages are not only Spanish). */
export async function checkoutFailure(
  error: unknown,
  locale: Locale,
  texts: { failed: string; expired: string },
): Promise<FormState> {
  if (!(error instanceof ApiError)) return { error: texts.failed };
  if (error.status === 401) {
    // The session died while the form was open: the next attempt starts a fresh one.
    await endSession();
    return { error: texts.expired };
  }
  const text = apiErrorText(locale, {
    code: error.code,
    reason: error.reason,
    message: error.message,
  });
  const details = error.details.map((detail) => detail.message);
  return {
    error: details.length ? `${text}\n${details.join('\n')}` : text,
    fieldErrors: Object.fromEntries(error.details.map((d) => [d.field, d.message])),
  };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (value: string) => UUID.test(value);

/** What the operator sells on one departure (public). Null when it cannot be loaded. */
export async function loadAvailability(query: URLSearchParams): Promise<TripAvailability | null> {
  try {
    return await apiRequest<TripAvailability>(`/trips/availability?${query}`, {
      auth: false,
      forwardClient: false,
    });
  } catch {
    return null;
  }
}

/** Whether this browser buys as a guest (no account yet); false when unknown. */
export async function loadIsGuest(): Promise<boolean> {
  try {
    return (await apiRequest<UserProfile>('/me')).guest;
  } catch {
    return false;
  }
}

/** Whether this browser is signed in to an account (not a guest, not anonymous). */
export async function loadIsRegistered(): Promise<boolean> {
  try {
    return !(await apiRequest<UserProfile>('/me')).guest;
  } catch {
    return false;
  }
}

/** The signed-in account's own data (not a guest's), to fill the first passenger; else null. */
export async function loadAccountTraveler(): Promise<{
  firstName: string;
  lastName: string;
  phone: string | null;
} | null> {
  try {
    const user = await apiRequest<UserProfile>('/me');
    if (user.guest || !user.firstName || !user.lastName) return null;
    return { firstName: user.firstName, lastName: user.lastName, phone: user.phone };
  } catch {
    return null;
  }
}

/**
 * The online methods a buyer of this operator can use now (ADR-229). Null when the question could
 * not be answered: the page then does not block anything (the payment step still checks).
 */
export async function loadAvailableMethods(
  organizationId: string,
  currency: string,
): Promise<PaymentMethod[] | null> {
  try {
    const { methods } = await apiRequest<AvailablePaymentMethods>(
      `/payments/available-methods?${new URLSearchParams({ organizationId, currency })}`,
      { auth: false, forwardClient: false },
    );
    return methods;
  } catch {
    return null;
  }
}

/** The BCV rate in force (public), to show bolívares next to dollars; null when there is none. */
export async function loadOfficialRate(): Promise<VesRate | null> {
  try {
    const { rate } = await apiRequest<{ rate: BcvRate | null }>('/exchange-rates/official', {
      auth: false,
      forwardClient: false,
    });
    return rate ? { unitsPerUsd: rate.unitsPerUsd, date: rate.date } : null;
  } catch {
    return null;
  }
}

/** The buyer's own booking; null when it is not theirs, not there or the session is gone. */
export async function loadBooking(id: string): Promise<Booking | null> {
  if (!isUuid(id)) return null;
  try {
    return await apiRequest<Booking>(`/me/bookings/${id}`);
  } catch (error) {
    if (error instanceof ApiError && error.status < 500) return null;
    throw error;
  }
}

/** The live GPS state and estimated arrival of the passenger's own booking. */
export async function loadBookingLive(id: string): Promise<BookingLive | null> {
  if (!isUuid(id)) return null;
  try {
    return await apiRequest<BookingLive>(`/me/bookings/${id}/live`);
  } catch (error) {
    if (error instanceof ApiError && error.status < 500) return null;
    throw error;
  }
}

/** The passenger's incident report for this booking, if one has already been filed. */
export async function loadBookingProblemReport(id: string): Promise<MyProblemReport | null> {
  if (!isUuid(id)) return null;
  try {
    return await apiRequest<MyProblemReport | null>(`/me/bookings/${id}/problem-report`);
  } catch (error) {
    if (error instanceof ApiError && error.status < 500) return null;
    throw error;
  }
}

/** What cancelling a booking would refund right now; null when it cannot be asked. */
export async function loadCancellationQuote(id: string): Promise<CancellationQuote | null> {
  if (!isUuid(id)) return null;
  try {
    return await apiRequest<CancellationQuote>(`/me/bookings/${id}/cancellation`);
  } catch (error) {
    if (error instanceof ApiError && error.status < 500) return null;
    throw error;
  }
}

/** How a held booking can be paid, with the amounts already converted. */
export async function loadPaymentOptions(id: string): Promise<PaymentOption[]> {
  try {
    return await apiRequest<PaymentOption[]>(`/me/bookings/${id}/payment-options`);
  } catch (error) {
    if (error instanceof ApiError && error.status < 500) return [];
    throw error;
  }
}

/** Seconds until `iso` by the server's clock (a visitor's phone clock may be wrong); never below 0. */
export function secondsUntil(iso: string): number {
  return Math.max(0, Math.round((Date.parse(iso) - Date.now()) / 1000));
}
