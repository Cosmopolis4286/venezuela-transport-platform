import { openText, sealText } from '@vtp/mobile-core';
import { File, Paths } from 'expo-file-system';
import { useSyncExternalStore } from 'react';
import { parseSavedTravelers, rememberTravelers, type SavedTraveler } from './saved-travelers';

// One copy in memory shared by every screen; the file is encrypted (it holds ID numbers).
let cache: SavedTraveler[] | null = null;
const listeners = new Set<() => void>();
const file = () => new File(Paths.document, 'saved-travelers.json');

function read(): SavedTraveler[] {
  if (cache) return cache;
  try {
    const f = file();
    cache = parseSavedTravelers(f.exists ? openText(f.textSync()) : null);
  } catch {
    cache = [];
  }
  return cache;
}

function write(list: SavedTraveler[]): void {
  cache = list;
  listeners.forEach((notify) => notify());
  try {
    const f = file();
    if (!list.length) {
      if (f.exists) f.delete();
      return;
    }
    if (!f.exists) f.create();
    f.write(sealText(JSON.stringify(list)));
  } catch {
    // Kept in memory; written again with the next booking.
  }
}

/** The people this passenger has travelled with, most recent first. */
export function useSavedTravelers(): SavedTraveler[] {
  return useSyncExternalStore((notify) => {
    listeners.add(notify);
    return () => listeners.delete(notify);
  }, read);
}

/** Remembers the people of a booking just made. */
export function saveTravelers(people: SavedTraveler[]): void {
  write(rememberTravelers(read(), people));
}

/** Forgets everyone: the next person on this phone must not see them. */
export function clearSavedTravelers(): void {
  write([]);
}
