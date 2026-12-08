import { File, Paths } from 'expo-file-system';
import { useSyncExternalStore } from 'react';
import { parseRecentRoutes, rememberRoute, type RecentRoute } from './recent-routes';

// One copy in memory shared by every screen, saved to a file so it is there next time.
let cache: RecentRoute[] | null = null;
const listeners = new Set<() => void>();
const file = () => new File(Paths.document, 'recent-routes.json');

function read(): RecentRoute[] {
  if (cache) return cache;
  try {
    const f = file();
    cache = parseRecentRoutes(f.exists ? f.textSync() : null);
  } catch {
    cache = [];
  }
  return cache;
}

/** The routes searched before, most recent first. */
export function useRecentRoutes(): RecentRoute[] {
  return useSyncExternalStore((notify) => {
    listeners.add(notify);
    return () => listeners.delete(notify);
  }, read);
}

/** Remembers a route the passenger just searched. */
export function saveRecentRoute(route: RecentRoute): void {
  cache = rememberRoute(read(), route);
  listeners.forEach((notify) => notify());
  try {
    const f = file();
    if (!f.exists) f.create();
    f.write(JSON.stringify(cache));
  } catch {
    // Kept in memory; written again with the next search.
  }
}

/** Forgets the saved routes: the next person on this phone must not see where the last one went. */
export function clearRecentRoutes(): void {
  cache = [];
  listeners.forEach((notify) => notify());
  try {
    const f = file();
    if (f.exists) f.delete();
  } catch {
    // Nothing to delete.
  }
}
