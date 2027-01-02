import { File, Paths } from 'expo-file-system';
import { useSyncExternalStore } from 'react';
import { parseFavoriteRoutes, toggleFavorite, type FavoriteRoute } from './favorite-routes';

// One copy in memory shared by every screen, saved to a file so it is there next time.
let cache: FavoriteRoute[] | null = null;
const listeners = new Set<() => void>();
const file = () => new File(Paths.document, 'favorite-routes.json');

function read(): FavoriteRoute[] {
  if (cache) return cache;
  try {
    const f = file();
    cache = parseFavoriteRoutes(f.exists ? f.textSync() : null);
  } catch {
    cache = [];
  }
  return cache;
}

/** The starred routes, newest first. */
export function useFavoriteRoutes(): FavoriteRoute[] {
  return useSyncExternalStore((notify) => {
    listeners.add(notify);
    return () => listeners.delete(notify);
  }, read);
}

/** Stars the route, or removes the star if it was already there. */
export function toggleFavoriteRoute(route: FavoriteRoute): void {
  cache = toggleFavorite(read(), route);
  listeners.forEach((notify) => notify());
  try {
    const f = file();
    if (!f.exists) f.create();
    f.write(JSON.stringify(cache));
  } catch {
    // Kept in memory; written again with the next change.
  }
}

/** Forgets the stars: the next person on this phone must not see where the last one goes. */
export function clearFavoriteRoutes(): void {
  cache = [];
  listeners.forEach((notify) => notify());
  try {
    const f = file();
    if (f.exists) f.delete();
  } catch {
    // Nothing to delete.
  }
}
