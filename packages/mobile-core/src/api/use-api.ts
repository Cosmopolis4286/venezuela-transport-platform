import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '../auth/auth-context';
import { ApiError } from './errors';
import { responseKey } from './response-cache';

export interface ApiResource<T> {
  data?: T;
  error?: ApiError;
  loading: boolean;
  /**
   * Set when the API could not be reached and `data` is the copy saved on the phone at this time
   * (apps with a response cache, ADR-051).
   */
  savedAt?: string;
  reload: () => Promise<void>;
  /** Replaces the data with a fresher copy, e.g. the response of a mutation. */
  mutate: (data: T) => void;
}

type Result<T> = { data?: T; error?: ApiError; loading: boolean; savedAt?: string };

/**
 * GETs `path` and keeps the latest result. `null` skips the request. Sends the session's token
 * unless `auth: false` (public endpoints, usable while signed out). When the app has a response
 * cache, each answer is saved and shown again, with `savedAt`, when there is no signal. Public
 * answers are saved only with `cache: true` (catalogs that change little: stops, help); ones that
 * go stale in seconds, like free seats, are never shown from the phone.
 */
export function useApi<T>(
  path: string | null,
  options: { auth?: boolean; cache?: boolean } = {},
): ApiResource<T> {
  const auth = options.auth ?? true;
  const saves = options.cache ?? auth;
  const { api, cache } = useAuth();
  // The answer is kept with the path it belongs to: after the path changes, the previous one is
  // never shown for the new screen (it would look loaded, with another booking's data).
  const [held, setHeld] = useState<{ path: string | null; result: Result<T> }>({
    path,
    result: { loading: path !== null },
  });
  const result: Result<T> = held.path === path ? held.result : { loading: path !== null };
  // The newest request wins: a slow reload of an old path or an older reload never overwrites it.
  const latest = useRef(0);
  const setResult = useCallback(
    (update: Result<T> | ((current: Result<T>) => Result<T>)) =>
      setHeld((current) => {
        const base = current.path === path ? current.result : { loading: path !== null };
        return { path, result: typeof update === 'function' ? update(base) : update };
      }),
    [path],
  );

  const load = useCallback(async (): Promise<Result<T>> => {
    if (path === null) return { loading: false };
    const key = responseKey(path);
    try {
      const data = await api.request<T>(path, { auth });
      if (saves) cache?.write(key, data);
      return { data, loading: false };
    } catch (error) {
      const apiError =
        error instanceof ApiError ? error : new ApiError(0, 'INTERNAL_ERROR', String(error));
      const saved = saves && apiError.code === 'NETWORK' ? cache?.read<T>(key) : null;
      return saved
        ? { data: saved.value, error: apiError, loading: false, savedAt: saved.savedAt }
        : { error: apiError, loading: false };
    }
  }, [api, cache, path, auth, saves]);

  useEffect(() => {
    let active = true;
    const ticket = ++latest.current;
    void load().then((next) => {
      if (active && ticket === latest.current) setResult(next);
    });
    return () => {
      active = false;
    };
  }, [load, setResult]);

  const reload = useCallback(async () => {
    const ticket = ++latest.current;
    setResult((current) => ({ ...current, loading: true }));
    const next = await load();
    if (ticket !== latest.current) return;
    // Keep showing the previous data if a background reload fails.
    setResult((current) =>
      next.error && current.data
        ? {
            ...current,
            loading: false,
            error: next.error,
            savedAt: next.savedAt ?? current.savedAt,
          }
        : next,
    );
  }, [load, setResult]);

  const mutate = useCallback((data: T) => setResult({ data, loading: false }), [setResult]);

  return { ...result, reload, mutate };
}
