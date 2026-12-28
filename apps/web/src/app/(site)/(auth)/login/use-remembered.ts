'use client';

import { useEffect, useState, useSyncExternalStore } from 'react';

const listeners = new Set<() => void>();

/**
 * A preference kept on this device only (never the e-mail or phone itself). Read with
 * `useSyncExternalStore`, so the server and the first client render agree on `fallback`.
 */
export function useRemembered<T extends string>(
  key: string,
  allowed: readonly T[],
  fallback: T,
): [T, (value: T) => void] {
  const read = (): T => {
    try {
      const value = localStorage.getItem(key);
      return allowed.includes(value as T) ? (value as T) : fallback;
    } catch {
      return fallback;
    }
  };
  const value = useSyncExternalStore(
    (notify) => {
      listeners.add(notify);
      return () => listeners.delete(notify);
    },
    read,
    () => fallback,
  );
  const set = (next: T) => {
    try {
      localStorage.setItem(key, next);
    } catch {
      // Private mode: the preference just is not kept.
    }
    listeners.forEach((listener) => listener());
  };
  return [value, set];
}

/** Seconds left until `iso`, ticking every second (0 once reached). */
export function useSecondsUntil(iso: string | undefined): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!iso) return;
    const tick = () => setNow(Date.now());
    const first = setTimeout(tick, 0);
    const timer = setInterval(tick, 1000);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [iso]);
  return iso ? Math.max(0, Math.ceil((Date.parse(iso) - now) / 1000)) : 0;
}

/** Counts `seconds` down once per `key` (a new lockout restarts it); 0 when there is none. */
export function useCountdown(seconds: number | undefined, key: unknown): number {
  const [deadline, setDeadline] = useState<{ key: unknown; at: number } | null>(null);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!seconds) return;
    const start = Date.now();
    const first = setTimeout(() => {
      setDeadline({ key, at: start + seconds * 1000 });
      setNow(Date.now());
    }, 0);
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [seconds, key]);
  if (!seconds || !deadline || deadline.key !== key) return seconds ?? 0;
  return Math.max(0, Math.ceil((deadline.at - now) / 1000));
}
