import type { RouteStatus, RouteSummary } from '@vtp/shared-types';

export type RouteView = 'all' | RouteStatus | 'attention';

/** What stops a route from selling, in the order the owner would fix it. */
export function routeIssue(route: RouteSummary): string | null {
  if (route.serviceNotice) return 'Marcada «sin servicio»';
  if (route.status === 'draft') {
    if (route.scheduleCount === 0) return 'Falta al menos un horario para publicarla';
    return 'Borrador: publícala para que la vean los pasajeros';
  }
  if (route.status === 'active' && route.scheduleCount === 0) return 'Activa pero sin horarios';
  return null;
}

/** An active route that cannot sell, or a draft with nothing scheduled. */
export const needsAttention = (route: RouteSummary) =>
  Boolean(route.serviceNotice) ||
  (route.status === 'active' && route.scheduleCount === 0) ||
  (route.status === 'draft' && route.scheduleCount === 0);

export function countRoutes(routes: readonly RouteSummary[]) {
  return {
    all: routes.length,
    active: routes.filter((r) => r.status === 'active' && !r.serviceNotice).length,
    draft: routes.filter((r) => r.status === 'draft').length,
    inactive: routes.filter((r) => r.status === 'inactive').length,
    attention: routes.filter(needsAttention).length,
    schedules: routes.reduce((sum, r) => sum + r.scheduleCount, 0),
  };
}

const fold = (text: string) =>
  text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();

export function filterRoutes(routes: readonly RouteSummary[], view: RouteView, query: string) {
  const q = fold(query.trim());
  return routes.filter((route) => {
    if (view === 'attention' ? !needsAttention(route) : view !== 'all' && route.status !== view) {
      return false;
    }
    if (!q) return true;
    return fold(`${route.name} ${route.origin.city} ${route.destination.city}`).includes(q);
  });
}
