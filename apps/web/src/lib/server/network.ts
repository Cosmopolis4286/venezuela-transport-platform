import 'server-only';
import {
  apiErrorText,
  type Departure,
  type Journey,
  type Locale,
  type NextDeparture,
  type OperatingZone,
  type PlanRideFilter,
  type Stop,
  type SupportContact,
  type TripPlan,
} from '@vtp/shared-types';
import { cacheLife } from 'next/cache';
import { connection } from 'next/server';
import { MESSAGES } from '@/i18n/messages';
import { ApiError, apiRequest } from './api';

/**
 * Active stops for the search form. Public data, cached for 30 seconds across requests.
 * Callers must be request-time (after `connection()`), so builds never call the API.
 */
async function cachedStops(): Promise<Stop[]> {
  'use cache';
  // Short: a locality VTP approves or a stop in review changes name and must show soon (ADR-322).
  cacheLife({ stale: 30, revalidate: 30, expire: 300 });
  return apiRequest<Stop[]>('/stops', { auth: false, forwardClient: false });
}

export async function getStops(): Promise<Stop[]> {
  await connection();
  return cachedStops();
}

/**
 * The zones that sell today (taxi and motorcycle by stretch, local buses); empty if the API is
 * down. Not cached: a zone switched on or off shows at once, and the call is small and public.
 */
export async function getActiveZones(): Promise<OperatingZone[]> {
  await connection();
  try {
    const zones = await apiRequest<OperatingZone[]>('/zones', {
      auth: false,
      forwardClient: false,
    });
    return zones.filter((zone) => zone.status === 'active');
  } catch {
    return [];
  }
}

async function cachedSupport(): Promise<SupportContact> {
  'use cache';
  cacheLife('minutes');
  return apiRequest<SupportContact>('/support', { auth: false, forwardClient: false });
}

/** Support WhatsApp and app download link; both null when not configured or the API is down. */
export async function getSupport(): Promise<SupportContact> {
  await connection();
  try {
    return await cachedSupport();
  } catch {
    return { whatsapp: null, androidApp: null };
  }
}

export type DepartureSearch =
  { departures: Departure[]; error?: undefined } | { departures?: undefined; error: string };

/** Departures are not cached: schedules change and the date window moves daily. */
export async function searchDepartures(
  from: string,
  to: string,
  date: string,
  locale: Locale,
): Promise<DepartureSearch> {
  const t = MESSAGES[locale].results;
  const query = new URLSearchParams({ from, to, date });
  try {
    return {
      departures: await apiRequest<Departure[]>(`/search/departures?${query}`, {
        auth: false,
        forwardClient: false,
      }),
    };
  } catch (error) {
    if (error instanceof ApiError && error.code === 'VALIDATION_FAILED') {
      return {
        error: from === to ? t.sameStop : t.dateRange,
      };
    }
    if (error instanceof ApiError) {
      return { error: apiErrorText(locale, { code: error.code, message: error.message }) };
    }
    return { error: apiErrorText(locale, { code: 'NETWORK' }) };
  }
}

/** The next day with departures after `date` (ADR-156), for an empty search. Null on any failure. */
export async function searchNextDeparture(
  from: string,
  to: string,
  date: string,
): Promise<string | null> {
  const query = new URLSearchParams({ from, to, date });
  try {
    const next = await apiRequest<NextDeparture>(`/search/next-departure?${query}`, {
      auth: false,
      forwardClient: false,
    });
    return next.date;
  } catch {
    return null;
  }
}

/** Trips with one change (ADR-141). Best effort: a failure just hides the section. */
/** Ways to make the trip, with a taxi or moto to a terminal included (ADR-324); none when it fails. */
export async function searchPlans(
  from: string,
  to: string,
  date: string,
  rides: PlanRideFilter,
): Promise<TripPlan[]> {
  const query = new URLSearchParams({ from, to, date, rides });
  try {
    return await apiRequest<TripPlan[]>(`/search/plans?${query}`, {
      auth: false,
      forwardClient: false,
    });
  } catch {
    return [];
  }
}

export async function searchJourneys(from: string, to: string, date: string): Promise<Journey[]> {
  const query = new URLSearchParams({ from, to, date });
  try {
    return await apiRequest<Journey[]>(`/search/journeys?${query}`, {
      auth: false,
      forwardClient: false,
    });
  } catch {
    return [];
  }
}
