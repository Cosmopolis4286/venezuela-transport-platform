import type { AuthResponse } from '@vtp/shared-types';
import { NextResponse, type NextRequest } from 'next/server';
import { clientHeaders, webTrustedHops } from './lib/client-headers';
import { LOCALE_COOKIE, localeRoute } from './lib/locale-routing';
import { cookieNames, needsRefresh, sessionCookies } from './lib/server/cookies';
import { createDedupedRefresh } from './lib/server/refresh';

/**
 * Two jobs:
 * - Public pages: sends `/`, `/buscar` and `/taxi/…` (WhatsApp tracking links) to the visitor's language (`/es`, `/en`, `/pt-br`) and
 *   remembers the language of every localized page visited.
 * - Signed-in areas: redirects to /login without a session and refreshes the access token shortly
 *   before it expires. Real authorization happens in the API on every call.
 */
const production = process.env.NODE_ENV === 'production';
const names = cookieNames(production);
const apiBase = (
  process.env.API_INTERNAL_BASE_URL ||
  process.env.NEXT_PUBLIC_API_BASE_URL ||
  ''
).replace(/\/+$/, '');

const refresh = createDedupedRefresh(async (refreshToken, client) => {
  const response = await fetch(`${apiBase}/auth/refresh`, {
    method: 'POST',
    headers: { ...client, 'content-type': 'application/json' },
    body: JSON.stringify({ refreshToken }),
    cache: 'no-store',
  });
  return response.ok ? ((await response.json()) as AuthResponse) : null;
});

function toLogin(request: NextRequest, expired: boolean): NextResponse {
  const url = new URL('/login', request.url);
  url.searchParams.set('next', request.nextUrl.pathname);
  if (expired) url.searchParams.set('expired', '1');
  const response = NextResponse.redirect(url);
  for (const name of Object.values(names)) response.cookies.delete(name);
  return response;
}

const YEAR_SECONDS = 365 * 24 * 3600;

function localize(request: NextRequest): NextResponse {
  const route = localeRoute(
    request.nextUrl.pathname,
    request.cookies.get(LOCALE_COOKIE)?.value,
    request.headers.get('accept-language'),
  );
  if ('redirect' in route) {
    const url = request.nextUrl.clone();
    url.pathname = route.redirect;
    return NextResponse.redirect(url);
  }
  const response = NextResponse.next();
  if (request.cookies.get(LOCALE_COOKIE)?.value !== route.locale) {
    response.cookies.set(LOCALE_COOKIE, route.locale, {
      path: '/',
      sameSite: 'lax',
      secure: production,
      maxAge: YEAR_SECONDS,
    });
  }
  return response;
}

/**
 * Keeps a session alive: when the access token is about to expire, renews it and passes the new
 * cookies to this render and to the browser. Null when the refresh token no longer works.
 */
async function renewSession(request: NextRequest): Promise<NextResponse | null> {
  const refreshToken = request.cookies.get(names.refresh)?.value;
  if (!refreshToken) return null;
  const access = request.cookies.get(names.access)?.value;
  if (!needsRefresh(access, request.cookies.get(names.accessExpiry)?.value))
    return NextResponse.next();

  const renewed = await refresh(
    refreshToken,
    clientHeaders(request.headers, webTrustedHops()),
  ).catch(() => null);
  if (!renewed) return null;

  const cookies = sessionCookies(renewed.tokens, production);
  // Forward the new tokens to this render, and store them in the browser.
  for (const cookie of cookies) request.cookies.set(cookie.name, cookie.value);
  const response = NextResponse.next({ request: { headers: request.headers } });
  for (const cookie of cookies) response.cookies.set(cookie.name, cookie.value, cookie.options);
  return response;
}

/** `/es/reserva/<id>`: the booking and payment page of the web checkout (a guest's session too), and the page where a guest follows a taxi ride. */
const BOOKING_PAGE = /^\/(es|en|pt-br)\/(reserva|taxi\/viaje)\//;

export async function proxy(request: NextRequest): Promise<NextResponse> {
  const { pathname } = request.nextUrl;
  if (BOOKING_PAGE.test(pathname)) {
    // Someone paying must not be signed out because the 15-minute access token ran out: renew it.
    // Without a working session the page itself says it cannot find the booking.
    if (!request.cookies.get(names.refresh)?.value) return localize(request);
    return (await renewSession(request)) ?? localize(request);
  }
  if (!pathname.startsWith('/portal') && !pathname.startsWith('/admin')) return localize(request);

  if (!request.cookies.get(names.refresh)?.value) return toLogin(request, false);
  return (await renewSession(request)) ?? toLogin(request, true);
}

export const config = {
  matcher: [
    '/portal/:path*',
    '/admin/:path*',
    '/',
    '/buscar',
    '/taxi/:path*',
    '/(es|en|pt-br)',
    '/(es|en|pt-br)/:path*',
  ],
};
