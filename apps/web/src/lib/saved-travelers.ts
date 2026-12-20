'use client';

import { useMemo, useSyncExternalStore } from 'react';
import { mergeSaved, parseSaved, type SavedTraveler } from './checkout';

/**
 * People the buyer asked this browser to remember, for the next purchase. Only on this device
 * (localStorage), only after ticking the box, and deletable at any time.
 */
const KEY = 'vtp.web.travelers';
const listeners = new Set<() => void>();

const read = (): string | null => {
  try {
    return window.localStorage.getItem(KEY);
  } catch {
    return null;
  }
};

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  window.addEventListener('storage', listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', listener);
  };
}

function write(value: string | null): void {
  try {
    if (value === null) window.localStorage.removeItem(KEY);
    else window.localStorage.setItem(KEY, value);
  } catch {
    // Storage blocked (private mode): nothing is remembered, and nothing breaks.
  }
  for (const listener of listeners) listener();
}

export function useSavedTravelers(): SavedTraveler[] {
  const raw = useSyncExternalStore(subscribe, read, () => null);
  return useMemo(() => parseSaved(raw), [raw]);
}

/** Adds `people` to what is remembered (no-op when nothing changes). */
export function rememberTravelers(people: SavedTraveler[]): void {
  const next = JSON.stringify(mergeSaved(parseSaved(read()), people));
  if (next !== read()) write(next);
}

export function forgetTravelers(): void {
  write(null);
}
