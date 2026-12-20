import type { TransportMode } from '@vtp/shared-types';

export interface GtfsStop {
  id: string;
  name: string;
  lat: number;
  lon: number;
}
export interface GtfsAgency {
  id: string;
  name: string;
}
export interface GtfsRoute {
  id: string;
  agencyId: string;
  name: string;
  mode: TransportMode;
  /** In travel order. */
  stops: { stopId: string; minutesFromOrigin: number }[];
}
export interface GtfsSchedule {
  id: string;
  routeId: string;
  /** `HH:MM[:SS]`. */
  departureTime: string;
  /** 0 = Sunday … 6 = Saturday. */
  daysOfWeek: number[];
  /** `YYYY-MM-DD`. */
  validFrom: string;
  validUntil: string | null;
  headwayMinutes: number | null;
  lastDepartureTime: string | null;
  /** Days it does not run (holidays), `YYYY-MM-DD` (ADR-085). */
  closedDates?: string[];
}

const FEED_TIMEZONE = 'America/Caracas';
/** GTFS has no taxi or motorcycle type; 1501 is the extended "communal taxi" one Google accepts. */
const ROUTE_TYPE: Record<TransportMode, number> = {
  bus: 3,
  car: 1501,
  motorcycle: 1501,
  boat: 4,
};
const GTFS_DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const OPEN_ENDED_DAYS = 365;

const csv = (rows: (string | number)[][]): string =>
  rows
    .map((row) =>
      row
        .map((cell) => {
          const text = String(cell);
          return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
        })
        .join(','),
    )
    .join('\r\n') + '\r\n';

const minutesOf = (time: string): number => {
  const [h, m] = time.split(':').map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
};
/** GTFS times may pass 24:00 for trips that run past midnight. */
const clock = (minutes: number): string =>
  `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}:00`;
const yyyymmdd = (date: string): string => date.replaceAll('-', '');

/**
 * The GTFS feed of the active routes (ADR-081), as `file name → CSV text`. Pure: the service reads
 * the rows. A route whose stops lack coordinates is left out, because a trip needs every stop.
 */
export function buildGtfs(input: {
  agencies: GtfsAgency[];
  stops: GtfsStop[];
  routes: GtfsRoute[];
  schedules: GtfsSchedule[];
  webUrl: string;
  today: string;
}): Record<string, string> {
  const stopById = new Map(input.stops.map((s) => [s.id, s]));
  const routes = input.routes.filter(
    (r) => r.stops.length >= 2 && r.stops.every((s) => stopById.has(s.stopId)),
  );
  const routeIds = new Set(routes.map((r) => r.id));
  const routeById = new Map(routes.map((r) => [r.id, r]));
  const schedules = input.schedules.filter(
    (s) => routeIds.has(s.routeId) && s.daysOfWeek.length > 0,
  );
  const usedAgencies = new Set(routes.map((r) => r.agencyId));
  const usedStops = new Set(routes.flatMap((r) => r.stops.map((s) => s.stopId)));
  const openEnd = new Date(`${input.today}T00:00:00Z`);
  openEnd.setUTCDate(openEnd.getUTCDate() + OPEN_ENDED_DAYS);
  const openEndDate = openEnd.toISOString().slice(0, 10);

  const files: Record<string, string> = {
    'agency.txt': csv([
      ['agency_id', 'agency_name', 'agency_url', 'agency_timezone', 'agency_lang'],
      ...input.agencies
        .filter((a) => usedAgencies.has(a.id))
        .map((a) => [a.id, a.name, input.webUrl, FEED_TIMEZONE, 'es']),
    ]),
    'stops.txt': csv([
      ['stop_id', 'stop_name', 'stop_lat', 'stop_lon'],
      ...input.stops
        .filter((s) => usedStops.has(s.id))
        .map((s) => [s.id, s.name, s.lat.toFixed(6), s.lon.toFixed(6)]),
    ]),
    'routes.txt': csv([
      ['route_id', 'agency_id', 'route_short_name', 'route_long_name', 'route_type'],
      ...routes.map((r) => [r.id, r.agencyId, '', r.name, ROUTE_TYPE[r.mode]]),
    ]),
    'calendar.txt': csv([
      ['service_id', ...GTFS_DAYS, 'start_date', 'end_date'],
      ...schedules.map((s) => [
        s.id,
        ...GTFS_DAYS.map((_, day) => (s.daysOfWeek.includes(day) ? 1 : 0)),
        yyyymmdd(s.validFrom),
        yyyymmdd(s.validUntil ?? openEndDate),
      ]),
    ]),
    'trips.txt': csv([
      ['route_id', 'service_id', 'trip_id'],
      ...schedules.map((s) => [s.routeId, s.id, s.id]),
    ]),
    'stop_times.txt': csv([
      ['trip_id', 'arrival_time', 'departure_time', 'stop_id', 'stop_sequence'],
      ...schedules.flatMap((s) =>
        routeById.get(s.routeId)!.stops.map((stop, i) => {
          const at = clock(minutesOf(s.departureTime) + stop.minutesFromOrigin);
          return [s.id, at, at, stop.stopId, i + 1];
        }),
      ),
    ]),
    'feed_info.txt': csv([
      ['feed_publisher_name', 'feed_publisher_url', 'feed_lang'],
      ['VTP', input.webUrl, 'es'],
    ]),
  };
  const closures = schedules.flatMap((s) =>
    (s.closedDates ?? []).map((date) => [s.id, yyyymmdd(date), 2]),
  );
  if (closures.length) {
    files['calendar_dates.txt'] = csv([['service_id', 'date', 'exception_type'], ...closures]);
  }
  const frequent = schedules.filter((s) => s.headwayMinutes && s.lastDepartureTime);
  if (frequent.length) {
    files['frequencies.txt'] = csv([
      ['trip_id', 'start_time', 'end_time', 'headway_secs', 'exact_times'],
      ...frequent.map((s) => [
        s.id,
        clock(minutesOf(s.departureTime)),
        clock(minutesOf(s.lastDepartureTime!) + 1),
        s.headwayMinutes! * 60,
        0,
      ]),
    ]);
  }
  return files;
}
