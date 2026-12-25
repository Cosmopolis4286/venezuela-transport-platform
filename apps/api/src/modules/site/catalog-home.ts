import type {
  CatalogCompany,
  CatalogDestination,
  CatalogHome,
  CatalogRoute,
  CatalogTerminal,
} from '@vtp/shared-types';

export const HOME_DESTINATIONS = 8;
export const HOME_ROUTES = 4;
export const HOME_CHIPS = 6;

/**
 * What the landing page shows, picked from the catalog lists: the busiest cities, and the routes
 * that run (no service notice) with the most weekly schedules, one per pair of cities so the page
 * does not repeat itself with several companies on the same corridor.
 */
export function buildHome(
  routes: CatalogRoute[],
  destinations: CatalogDestination[],
  companies: CatalogCompany[],
  terminals: CatalogTerminal[],
): CatalogHome {
  const busiest = [...destinations]
    .filter((d) => d.routesIn + d.routesOut > 0)
    .sort(
      (a, b) =>
        b.routesIn + b.routesOut - (a.routesIn + a.routesOut) || a.city.localeCompare(b.city, 'es'),
    );
  const running = routes
    .filter((r) => !r.serviceNotice && r.scheduleCount > 0 && r.originId !== r.destinationId)
    .sort((a, b) => b.scheduleCount - a.scheduleCount || a.name.localeCompare(b.name, 'es'));
  const seen = new Set<string>();
  const onePerPair = running.filter((r) => {
    const pair = `${r.originCity}>${r.destinationCity}`;
    if (seen.has(pair)) return false;
    seen.add(pair);
    return true;
  });
  return {
    stats: {
      routes: routes.length,
      companies: companies.length,
      destinations: destinations.filter((d) => d.routesIn + d.routesOut > 0).length,
      terminals: terminals.length,
    },
    destinations: busiest.slice(0, HOME_DESTINATIONS),
    routes: onePerPair.slice(0, HOME_ROUTES),
    chips: onePerPair.slice(0, HOME_CHIPS).map((r) => ({
      originId: r.originId,
      originCity: r.originCity,
      destinationId: r.destinationId,
      destinationCity: r.destinationCity,
      fare: r.fare,
    })),
  };
}
