import 'server-only';
import {
  isApiErrorResponse,
  type ApiErrorCode,
  type ApiErrorReason,
  type ApiFieldError,
} from '@vtp/shared-types';
import { cookies, headers as requestHeaders } from 'next/headers';
import { redirect } from 'next/navigation';
import { clientHeaders, webTrustedHops } from '../client-headers';
import { errorMessage } from '../errors';
import { cookieNames } from './cookies';
import { apiBaseUrl, isProduction } from './env';

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: ApiErrorCode | undefined,
    message: string,
    readonly details: ApiFieldError[] = [],
    readonly reason?: ApiErrorReason,
    readonly retryAfterSeconds?: number,
    readonly attemptsLeft?: number,
  ) {
    super(message);
  }

  /** Spanish, user-facing. */
  get userMessage(): string {
    return errorMessage(this.code, this.message, this.reason);
  }
}

interface ApiRequest {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  body?: unknown;
  /** Defaults to true: send the session's access token. */
  auth?: boolean;
  /** Override the token (e.g. right after login, before cookies reach the browser). */
  accessToken?: string;
  /**
   * Defaults to true: tell the API the visitor's address and browser (per-IP limits, sessions).
   * Pass false inside `'use cache'` functions, which run outside any one visitor's request.
   */
  forwardClient?: boolean;
}

/** The visitor's address and browser, for the API (see client-headers.ts). */
async function visitorHeaders(): Promise<Record<string, string>> {
  return clientHeaders(await requestHeaders(), webTrustedHops());
}

async function accessTokenFromCookies(): Promise<string | undefined> {
  return (await cookies()).get(cookieNames(isProduction).access)?.value;
}

/** Raw call; throws ApiError on non-2xx. */
export async function apiRequest<T>(path: string, options: ApiRequest = {}): Promise<T> {
  const headers: Record<string, string> = {
    ...(options.forwardClient === false ? {} : await visitorHeaders()),
    accept: 'application/json',
  };
  const isForm = options.body instanceof FormData;
  // A form (file upload) sets its own content type with the boundary.
  if (options.body !== undefined && !isForm) headers['content-type'] = 'application/json';
  if (options.auth !== false) {
    const token = options.accessToken ?? (await accessTokenFromCookies());
    if (token) headers.authorization = `Bearer ${token}`;
  }
  const response = await fetch(`${apiBaseUrl}${path}`, {
    method: options.method ?? 'GET',
    headers,
    body:
      options.body === undefined
        ? undefined
        : isForm
          ? (options.body as FormData)
          : JSON.stringify(options.body),
    cache: 'no-store',
  });
  if (response.status === 204) return undefined as T;
  const body: unknown = await response.json().catch(() => undefined);
  if (!response.ok) {
    // The session still has to pass two-step verification (ADR-352): ask for the code.
    if (
      response.status === 403 &&
      isApiErrorResponse(body) &&
      body.error.reason === 'MFA_REQUIRED' &&
      !path.startsWith('/me/mfa') &&
      !path.startsWith('/auth/')
    ) {
      redirect('/login/mfa');
    }
    // Platform staff must turn on two-step verification first (ADR-360).
    if (
      response.status === 403 &&
      isApiErrorResponse(body) &&
      body.error.reason === 'MFA_SETUP_REQUIRED' &&
      !path.startsWith('/me/mfa') &&
      !path.startsWith('/auth/') &&
      path !== '/me'
    ) {
      redirect('/login/mfa-setup');
    }
    if (isApiErrorResponse(body)) {
      throw new ApiError(
        response.status,
        body.error.code,
        body.error.message,
        body.error.details,
        body.error.reason,
        body.error.retryAfterSeconds,
        body.error.attemptsLeft,
      );
    }
    throw new ApiError(response.status, undefined, `API error ${response.status}`);
  }
  return body as T;
}

/** For Server Components: on an expired session, send the user to sign in. */
export async function apiFetch<T>(path: string, options: ApiRequest = {}): Promise<T> {
  try {
    return await apiRequest<T>(path, options);
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) redirect('/login?expired=1');
    throw error;
  }
}

/** Streams a protected file from the API (documents). */
export async function apiFile(path: string): Promise<Response> {
  const token = await accessTokenFromCookies();
  return fetch(`${apiBaseUrl}${path}`, {
    headers: {
      ...(await visitorHeaders()),
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    cache: 'no-store',
  });
}
