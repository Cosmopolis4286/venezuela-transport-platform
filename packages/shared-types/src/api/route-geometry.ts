/**
 * The line a route follows on the map (ADR-301): a track the company loads from a GPX or GeoJSON
 * file (OpenStreetMap, a GPS, Google My Maps…). It is only drawn: fares, ETAs and seats do not
 * depend on it. Without one the map shows the straight line between stops.
 */

/** The biggest file the panel accepts (a 300 km track recorded every few seconds is ~1 MB). */
export const ROUTE_GEOMETRY_MAX_BYTES = 3_000_000;
/** Points kept after simplifying: enough for a smooth line on a phone, light to download. */
export const ROUTE_GEOMETRY_MAX_POINTS = 1500;

/** `[latitude, longitude]` pairs, in the order the vehicle travels the route. */
export type RoutePoint = [number, number];

export interface RouteGeometry {
  routeId: string;
  /** Empty when the route has no track. */
  points: RoutePoint[];
  /** Length of the track in km (0 without track). */
  lengthKm: number;
  /** When the track was loaded; null without track. */
  updatedAt: string | null;
}
