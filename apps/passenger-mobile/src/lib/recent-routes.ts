import type { StopSummary } from '@vtp/shared-types';

/** A trip the passenger searched before: "Mi ruta de siempre". Kept on the phone only. */
export interface RecentRoute {
  from: StopSummary;
  to: StopSummary;
}

export const MAX_RECENT_ROUTES = 4;

/** Puts the route first (once), keeping the most recent `MAX_RECENT_ROUTES`. */
export function rememberRoute(list: RecentRoute[], route: RecentRoute): RecentRoute[] {
  const rest = list.filter((r) => r.from.id !== route.from.id || r.to.id !== route.to.id);
  return [route, ...rest].slice(0, MAX_RECENT_ROUTES);
}

/** Reads what a file held, ignoring anything that is not a list of routes. */
export function parseRecentRoutes(text: string | null): RecentRoute[] {
  if (!text) return [];
  try {
    const data: unknown = JSON.parse(text);
    if (!Array.isArray(data)) return [];
    return data
      .filter((r): r is RecentRoute => {
        const route = r as Partial<RecentRoute> | null;
        return Boolean(route?.from?.id && route.to?.id && route.from.name && route.to.name);
      })
      .slice(0, MAX_RECENT_ROUTES);
  } catch {
    return [];
  }
}
