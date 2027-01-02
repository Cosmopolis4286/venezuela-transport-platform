import type { RecentRoute } from './recent-routes';

/** Routes the passenger starred ("Casa → Trabajo"): one tap to search them. Kept on the phone only. */
export type FavoriteRoute = RecentRoute;

export const MAX_FAVORITE_ROUTES = 6;

export const sameRoute = (a: RecentRoute, b: RecentRoute) =>
  a.from.id === b.from.id && a.to.id === b.to.id;

export const isFavorite = (list: FavoriteRoute[], route: RecentRoute) =>
  list.some((r) => sameRoute(r, route));

/**
 * Stars the route (newest first) or removes the star if it was there. When the list is full the
 * oldest star leaves, so starring never fails silently.
 */
export function toggleFavorite(list: FavoriteRoute[], route: RecentRoute): FavoriteRoute[] {
  if (isFavorite(list, route)) return list.filter((r) => !sameRoute(r, route));
  return [route, ...list].slice(0, MAX_FAVORITE_ROUTES);
}

/** Recent routes that are not starred yet: a starred route is shown once, in its own list. */
export const withoutFavorites = (recent: RecentRoute[], favorites: FavoriteRoute[]) =>
  recent.filter((r) => !isFavorite(favorites, r));

/** Reads what a file held, ignoring anything that is not a list of routes. */
export function parseFavoriteRoutes(text: string | null): FavoriteRoute[] {
  if (!text) return [];
  try {
    const data: unknown = JSON.parse(text);
    if (!Array.isArray(data)) return [];
    return data
      .filter((r): r is FavoriteRoute => {
        const route = r as Partial<FavoriteRoute> | null;
        return Boolean(route?.from?.id && route.to?.id && route.from.name && route.to.name);
      })
      .slice(0, MAX_FAVORITE_ROUTES);
  } catch {
    return [];
  }
}
