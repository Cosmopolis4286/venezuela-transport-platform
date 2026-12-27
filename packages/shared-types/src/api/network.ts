import type { VehicleAmenity } from './fleet.js';
import type { Reliability } from './reliability.js';
import type { Rating } from './reviews.js';
import { DEFAULT_LOCALE, INTL_LOCALES, type Locale } from '../i18n/locales.js';
import { SHARED_MESSAGES } from '../i18n/shared-messages.js';
import type { Organization, OrganizationType } from './organizations.js';
import type { RouteOfficialFare } from './official-fares.js';
import type { LiveMapVisibility, LiveSharing } from './live-map.js';

/**
 * The transport network: stops (terminals and roadside stops) curated by the platform, and the
 * routes, fares and recurring schedules each bus company or taxi line publishes on top of them.
 * All local times are Venezuelan time (America/Caracas, UTC-4, no daylight saving).
 */
export const NETWORK_TIME_ZONE = 'America/Caracas';
export const NETWORK_UTC_OFFSET = '-04:00';

/** Organization types that publish routes. Terminals host them but do not run them. */
export const ROUTE_OPERATOR_TYPES = [
  'bus_company',
  'taxi_line',
  'moto_line',
] as const satisfies readonly OrganizationType[];

export function runsRoutes(type: OrganizationType): boolean {
  return (ROUTE_OPERATOR_TYPES as readonly OrganizationType[]).includes(type);
}

// --- Transport modes -------------------------------------------------------------------------

/**
 * The kind of vehicle a route runs and a vehicle is (ADR-028). Each route has one mode, so each
 * mode has its own fares for the same pair of stops.
 */
export const TRANSPORT_MODES = ['bus', 'car', 'motorcycle', 'boat'] as const;
export type TransportMode = (typeof TRANSPORT_MODES)[number];

export const TRANSPORT_MODE_LABELS: Record<TransportMode, string> =
  SHARED_MESSAGES.es.transportMode;

/** Modes each organization type runs; the first is the default for new routes and vehicles. */
export const TRANSPORT_MODES_BY_ORGANIZATION_TYPE: Record<
  OrganizationType,
  readonly TransportMode[]
> = {
  bus_company: ['bus', 'boat'],
  taxi_line: ['car'],
  moto_line: ['motorcycle'],
  terminal: [],
  tourism_operator: [],
};

export function modesFor(type: OrganizationType): readonly TransportMode[] {
  return TRANSPORT_MODES_BY_ORGANIZATION_TYPE[type];
}

/**
 * A motorcycle carries one passenger (decided by the product owner): its departures have one
 * seat and no seat map, and its vehicles have no seat map either.
 */
export const MOTORCYCLE_SEATS = 1;

// --- Stops -------------------------------------------------------------------------------------

/** `dock`: an embarcadero, where boats load and unload (ADR-203). */
export const STOP_KINDS = ['terminal', 'stop', 'dock'] as const;
export type StopKind = (typeof STOP_KINDS)[number];

export const STOP_KIND_LABELS: Record<StopKind, string> = SHARED_MESSAGES.es.stopKind;

export interface Stop {
  id: string;
  kind: StopKind;
  name: string;
  city: string;
  state: string;
  address: string | null;
  latitude: number | null;
  longitude: number | null;
  /** Terminal organization that operates this stop, if it is on the platform. */
  operatorOrganizationId: string | null;
  /** Inactive stops are hidden from search and cannot be added to routes. */
  active: boolean;
  /** Operating zone (city or region) the stop belongs to; null = not assigned yet. */
  zoneId: string | null;
  /** Created for a locality a driver proposed that VTP has not decided yet (ADR-321): shown as «por confirmar». */
  provisional?: boolean;
}

/** `POST /api/v1/admin/stops` and `PATCH /api/v1/admin/stops/:stopId` (all optional on PATCH). */
export interface StopInput {
  kind: StopKind;
  name: string;
  city: string;
  state: string;
  address?: string | null;
  /** Both or neither. WGS 84. */
  latitude?: number | null;
  longitude?: number | null;
  operatorOrganizationId?: string | null;
  active?: boolean;
  /** Omitted on create: assigned to the zone whose area contains the location, if any. */
  zoneId?: string | null;
}

/** Compact stop shown inside routes and departures. */
export type StopSummary = Pick<Stop, 'id' | 'kind' | 'name' | 'city' | 'state'> &
  /** Where the stop is, for the route map in search results; absent or null when not set. */
  Partial<Pick<Stop, 'latitude' | 'longitude' | 'provisional'>>;

// --- Routes ------------------------------------------------------------------------------------

/**
 * `draft` → being prepared, invisible to passengers. `active` → its schedules appear in search.
 * `inactive` → withdrawn. Only active organizations can activate routes.
 */
export const ROUTE_STATUSES = ['draft', 'active', 'inactive'] as const;
export type RouteStatus = (typeof ROUTE_STATUSES)[number];

export const ROUTE_STATUS_LABELS: Record<RouteStatus, string> = {
  draft: 'Borrador',
  active: 'Activa',
  inactive: 'Inactiva',
};

export interface RouteStop {
  stop: StopSummary;
  /** 0 for the origin, then strictly increasing. */
  sequence: number;
  /** Travel time from the origin to this stop. 0 for the origin. */
  minutesFromOrigin: number;
}

export const CURRENCIES = ['USD', 'VES'] as const;
export type Currency = (typeof CURRENCIES)[number];

/** Price to travel from one stop of a route to a later one. */
export interface Fare {
  fromStopId: string;
  toStopId: string;
  /** Decimal with two places, e.g. `"25.00"`. */
  amount: string;
  currency: Currency;
}

/**
 * Class of service of a schedule, from plainest to most comfortable (`sleeper` is the bus with
 * reclining beds). What each unit offers (air, Wi-Fi, water…) is not decided by the class but by the
 * vehicle's own `amenities` (ADR-279).
 */
export const SERVICE_CLASSES = ['standard', 'comfort', 'executive', 'premium', 'sleeper'] as const;
export type ServiceClass = (typeof SERVICE_CLASSES)[number];

export const SERVICE_CLASS_LABELS: Record<ServiceClass, string> = SHARED_MESSAGES.es.serviceClass;

/** 0 = domingo … 6 = sábado (same as `Date#getUTCDay`). */
export const DAY_OF_WEEK_LABELS = [
  'Domingo',
  'Lunes',
  'Martes',
  'Miércoles',
  'Jueves',
  'Viernes',
  'Sábado',
] as const;

/** A recurring departure from the route's origin. */
export interface Schedule {
  id: string;
  /** Local time at the origin, `HH:MM`. */
  departureTime: string;
  /** Sorted, unique, 0–6. */
  daysOfWeek: number[];
  /** ISO dates (YYYY-MM-DD), inclusive. */
  validFrom: string;
  validUntil: string | null;
  serviceClass: ServiceClass;
  /**
   * What the line promises on this service (air, Wi-Fi, water…), shown while searching and buying
   * (ADR-282). The ticket shows what the assigned unit really has.
   */
  amenities: VehicleAmenity[];
  seats: number;
  /** Seat map passengers choose from; `seats` then equals its capacity. */
  seatLayoutId: string | null;
  /**
   * Frequency service (urban and suburban): a unit leaves every `headwayMinutes` from
   * `departureTime` to `lastDepartureTime`. Passengers buy an open ticket for the day, valid on
   * any unit, without choosing a seat; `seats` is the capacity of one unit. Null: one departure.
   */
  headwayMinutes: number | null;
  lastDepartureTime: string | null;
  /** "Sale cuando se llena" (ADR-132): leaves once this many passengers have paid; null: fixed time. */
  minPassengers: number | null;
  /** A passenger may pay the free seats to leave now (ADR-219); only on the platform's own line. */
  allowEmptySeats?: boolean;
  /** Price of each empty seat as a percentage of the fare (50 to 100); null: the platform's default. */
  emptySeatsPercent?: number | null;
  active: boolean;
  /** Published by a driver with "Voy saliendo" (ADR-056): one departure, that day only. */
  publishedByDriver: boolean;
}

/** `POST …/routes/:routeId/schedules` and `PATCH …/schedules/:scheduleId` (all optional on PATCH). */
export interface ScheduleInput {
  departureTime: string;
  daysOfWeek: number[];
  validFrom: string;
  validUntil?: string | null;
  serviceClass: ServiceClass;
  /** What the line promises on this service; omitted: none (PATCH keeps what it has). */
  amenities?: VehicleAmenity[];
  /** Required without a seat layout; with one, the layout's capacity is used. */
  seats?: number;
  seatLayoutId?: string | null;
  /** Both or neither; frequency schedules have no seat layout. */
  headwayMinutes?: number | null;
  lastDepartureTime?: string | null;
  /** 2 up to the seats; not for frequency schedules. */
  minPassengers?: number | null;
  /** ADR-219: only on cars of up to 8 seats, not on frequency schedules. */
  allowEmptySeats?: boolean;
  /** 50 to 100, or null for the platform's default. */
  emptySeatsPercent?: number | null;
  active?: boolean;
}

/** Minutes between units on a frequency schedule. */
export const MIN_HEADWAY_MINUTES = 3;
export const MAX_HEADWAY_MINUTES = 180;

/**
 * Units a frequency schedule runs in a day (`HH:MM` times on the same day), so the day's open
 * tickets are capped at `seats × runs`. 1 for a single departure.
 */
export function frequencyRuns(
  departureTime: string,
  lastDepartureTime: string | null,
  headwayMinutes: number | null,
): number {
  if (!lastDepartureTime || !headwayMinutes) return 1;
  const minutes = (time: string) => {
    const [h = 0, m = 0] = time.split(':').map(Number);
    return h * 60 + m;
  };
  const span = minutes(lastDepartureTime) - minutes(departureTime);
  return span < 0 ? 1 : Math.floor(span / headwayMinutes) + 1;
}

/**
 * The next unit of a frequency service at the boarding stop: the first one on or after `now`, on
 * the grid `departsAt + k × headwayMinutes` up to `lastDepartsAt`. Null when the last one left.
 * Returned as an ISO timestamp with the same offset as `departsAt`.
 */
export function nextFrequencyUnit(
  departsAt: string,
  lastDepartsAt: string,
  headwayMinutes: number,
  now: number = Date.now(),
): string | null {
  const first = Date.parse(departsAt);
  const last = Date.parse(lastDepartsAt);
  const step = headwayMinutes * 60_000;
  if (!Number.isFinite(first) || !Number.isFinite(last) || step <= 0 || now > last) return null;
  const k = now <= first ? 0 : Math.ceil((now - first) / step);
  const next = first + k * step;
  if (next > last) return null;
  const offset = departsAt.slice(-6);
  // `localTimestamp`-style: shift to the offset's wall clock and print it.
  const sign = offset.startsWith('-') ? -1 : 1;
  const [oh = 0, om = 0] = offset.slice(1).split(':').map(Number);
  const shifted = new Date(next + sign * (oh * 60 + om) * 60_000);
  return `${shifted.toISOString().slice(0, 19)}${offset}`;
}

/**
 * `interurban`: between cities (bus terminals). `suburban`: urban and suburban service (buses,
 * por puesto). Decides who is paid by default (ADR-030).
 */
export const ROUTE_SCOPES = ['interurban', 'suburban'] as const;
export type RouteScope = (typeof ROUTE_SCOPES)[number];

export const ROUTE_SCOPE_LABELS: Record<RouteScope, string> = {
  interurban: 'Interurbana',
  suburban: 'Urbana o suburbana',
};

/** Who receives the fares of a route: the line/company, or the driver of each trip (ADR-030). */
export const PAYEES = ['organization', 'driver'] as const;
export type Payee = (typeof PAYEES)[number];

export const PAYEE_LABELS: Record<Payee, string> = {
  organization: 'La empresa o línea',
  driver: 'El conductor de cada viaje',
};

/** Interurban routes pay the line; suburban ones the driver, unless the route says otherwise. */
export function defaultPayee(scope: RouteScope): Payee {
  return scope === 'suburban' ? 'driver' : 'organization';
}

export interface Route {
  id: string;
  organizationId: string;
  name: string;
  /** Set when the route is created; never changes. */
  mode: TransportMode;
  status: RouteStatus;
  scope: RouteScope;
  /** The route's own choice; null uses `defaultPayee(scope)`. */
  payeeOverride: Payee | null;
  /** Who is paid for this route's sales. */
  payee: Payee;
  /**
   * Extra per passenger, in the fare's currency, to be picked up at their door instead of at the
   * stop (ADR-054); null when the route does not offer it.
   */
  doorPickupSurcharge: string | null;
  /** Kilometers of the route, written by the company (ADR-200); null: not given. */
  distanceKm: string | null;
  /** Its drivers may publish departures themselves with "Voy saliendo" (ADR-056). */
  driverDepartures: boolean;
  /** Who sees the cars of this route on a map (ADR-062). */
  liveMap: LiveMapVisibility;
  /** How its drivers share where they are. */
  liveSharing: LiveSharing;
  serviceNotice: ServiceNotice | null;
  /** The official fare (US$) of each stretch the route prices that has one (ADR-060). */
  officialFares: RouteOfficialFare[];
  stops: RouteStop[];
  fares: Fare[];
  schedules: Schedule[];
  createdAt: string;
}

/** What `GET /organizations/:id/routes` lists. */
/**
 * "Sin servicio" (ADR-058): the line says a route is not running (fuel, road, rain). New bookings
 * are refused while it lasts and the passengers who hold tickets are told.
 */
export interface ServiceNotice {
  reason: string;
  /** When it was set (UTC ISO). */
  since: string;
}

export interface RouteSummary {
  id: string;
  name: string;
  mode: TransportMode;
  status: RouteStatus;
  /** Set while the line says the route is not running (ADR-058). */
  serviceNotice: ServiceNotice | null;
  origin: StopSummary;
  destination: StopSummary;
  stopCount: number;
  scheduleCount: number;
}

/**
 * `POST /organizations/:organizationId/routes` and `PATCH …/routes/:routeId`.
 * `stops` is the full ordered list; replacing it drops fares whose stops left the route or
 * changed order.
 */
export interface RouteInput {
  name: string;
  stops: { stopId: string; minutesFromOrigin: number }[];
  /** Default `interurban`. */
  scope?: RouteScope;
  /** Null (or omitted) uses the default for the scope. */
  payeeOverride?: Payee | null;
  /** Only on creation; defaults to the organization's first mode (`modesFor`). */
  mode?: TransportMode;
  /** Pickup at the passenger's door, e.g. "0.70" per passenger; null turns it off (ADR-054). */
  doorPickupSurcharge?: string | null;
  /** Kilometers of the route, e.g. "410.5"; null clears it (ADR-200). */
  distanceKm?: string | null;
  /** Let its drivers publish departures with "Voy saliendo" (ADR-056). */
  driverDepartures?: boolean;
  /** Who sees the cars on a map (ADR-062). */
  liveMap?: LiveMapVisibility;
  /** How the drivers share their position. */
  liveSharing?: LiveSharing;
}

/** `PUT …/routes/:routeId/fares` replaces every fare of the route. */
export interface ReplaceFaresRequest {
  fares: Fare[];
}

/** `POST …/routes/:routeId/status` */
export interface ChangeRouteStatusRequest {
  status: RouteStatus;
}

// --- Search ------------------------------------------------------------------------------------

/**
 * `GET /api/v1/search/departures?from=<stopId>&to=<stopId>&date=YYYY-MM-DD[&mode=bus]` (public).
 * Without `mode`, every mode.
 */
export interface Departure {
  scheduleId: string;
  mode: TransportMode;
  /** Long trip between cities, or a short urban or suburban one (the passenger app tells them apart). */
  scope: RouteScope;
  /** Date the bus leaves the route's origin (may be the day before `departsAt` at an intermediate stop). */
  serviceDate: string;
  operator: Pick<Organization, 'id' | 'type' | 'legalName' | 'tradeName' | 'brandLogoUrl'> & {
    /** The line's stars from its passengers (ADR-073); null with too few reviews. */
    rating: Rating | null;
    /** How often the line's departures ran in the last 30 days (ADR-131). */
    reliability: Reliability;
  };
  route: { id: string; name: string };
  from: StopSummary;
  to: StopSummary;
  /** ISO-8601 with the Venezuelan offset, e.g. `2026-10-20T08:30:00-04:00`. */
  departsAt: string;
  arrivesAt: string;
  durationMinutes: number;
  serviceClass: ServiceClass;
  /** What the line promises on this service (ADR-282); empty when it did not say. */
  amenities: VehicleAmenity[];
  seats: number;
  /** Seats not held or sold on this departure. */
  seatsAvailable: number;
  /** Null when the operator has not priced this pair of stops. */
  fare: Pick<Fare, 'amount' | 'currency'> | null;
  /** Extra per passenger to be picked up at the door (ADR-054); null when not offered. */
  doorPickupSurcharge: string | null;
  /** The line says this route is not running now (ADR-058): it cannot be booked. */
  serviceNotice: ServiceNotice | null;
  /** Carrier confirmation for this exact service date; only confirmed departures can be booked. */
  operationalStatus: 'pending' | 'confirmed' | 'vehicle_unavailable';
  /** Minutes the dispatcher announced the departure leaves late; absent or null: on time (ADR-184). */
  delayMinutes?: number | null;
  /** Who sees the cars of this route on a map (ADR-062); `public`: `GET /routes/:id/live`. */
  liveMap: LiveMapVisibility;
  /** The official fare (US$) of this stretch for this vehicle type; null when none (ADR-060). */
  officialFare: string | null;
  /** The line charges more than the official fare (compared in US$ at the BCV rate). */
  aboveOfficialFare: boolean;
  /** Platform service fee (percentage, e.g. "15.00") charged on top of the fare (ADR-029). */
  serviceFeeRate: string;
  /**
   * Frequency service: a unit every `headwayMinutes` from `departsAt` (the first) to
   * `lastDepartsAt` (the last), at the boarding stop; the ticket is open for the day.
   */
  headwayMinutes: number | null;
  lastDepartsAt: string | null;
  /**
   * "Sale cuando se llena" (ADR-132): the departure time is the earliest; it only leaves with
   * `minPassengers` passengers. `missing` is how many are still needed (0: it leaves).
   */
  fillToDepart: { minPassengers: number; booked: number; missing: number } | null;
}

/**
 * The service fee on `fares` at `rate` percent and the total the passenger pays, rounded half up
 * to cents exactly as the API does (ADR-029). For showing prices; the API's booking is the truth.
 */
export function withServiceFee(fares: string, rate: string): { fee: string; total: string } {
  const scaled = (value: string) => {
    const [whole = '0', fraction = ''] = value.split('.');
    return BigInt(whole) * 100n + BigInt((fraction + '00').slice(0, 2));
  };
  const cents = scaled(fares);
  const product = cents * scaled(rate);
  const fee = (product * 2n + 10_000n) / 20_000n;
  const show = (value: bigint) => `${value / 100n}.${(value % 100n).toString().padStart(2, '0')}`;
  return { fee: show(fee), total: show(cents + fee) };
}

/** `HH:MM` on a 24-hour clock. */
export function isTimeOfDay(value: string): boolean {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}

/** `"8 h 30 min"` style durations for listings. */
export function formatDuration(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (!hours) return `${rest} min`;
  return rest ? `${hours} h ${rest} min` : `${hours} h`;
}

// --- Display helpers (web and mobile) -------------------------------------------------------

/** `NETWORK_UTC_OFFSET` in milliseconds; the only place it is turned into a number. */
const NETWORK_OFFSET_MS = (() => {
  const [, sign, hours, minutes] = /^([+-])(\d{2}):(\d{2})$/.exec(NETWORK_UTC_OFFSET)!;
  return (sign === '-' ? -1 : 1) * (Number(hours) * 60 + Number(minutes)) * 60_000;
})();

/** An instant as a Venezuelan ISO timestamp: `2026-10-20T21:30:00-04:00`. */
export function toNetworkIso(instant: Date | string | number): string {
  const ms = new Date(instant).getTime() + NETWORK_OFFSET_MS;
  return `${new Date(ms).toISOString().slice(0, 19)}${NETWORK_UTC_OFFSET}`;
}

/** `HH:MM` in Venezuela for an instant, e.g. a UTC `boardedAt` from the API. */
export function networkClock(instant: Date | string | number): string {
  return toNetworkIso(instant).slice(11, 16);
}

/** Today's date in Venezuela (UTC−4, no daylight saving), `YYYY-MM-DD`. */
export function todayInVenezuela(now = new Date()): string {
  return toNetworkIso(now).slice(0, 10);
}

/** A real calendar day written `YYYY-MM-DD` (rejects `2026-02-30` and `2026-13-45`). */
export function isCalendarDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
}

/** `from`/`to` of a report: both real days, in order, and no longer than `maxDays` days. */
export function isValidDayRange(from: string, to: string, maxDays: number): boolean {
  if (!isCalendarDate(from) || !isCalendarDate(to) || from > to) return false;
  const days = (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000 + 1;
  return days <= maxDays;
}

/** `HH:MM` of a local ISO timestamp such as `2026-10-20T21:30:00-04:00`. */
export function localTime(iso: string): string {
  return iso.slice(11, 16);
}

/** Calendar days between two local ISO dates/timestamps (by their date part). */
export function daysBetween(fromIso: string, toIso: string): number {
  const day = (iso: string) => Date.parse(`${iso.slice(0, 10)}T00:00:00Z`);
  return Math.round((day(toIso) - day(fromIso)) / 86_400_000);
}

/** "martes, 20 de octubre" / "Tuesday, October 20" / "terça-feira, 20 de outubro" */
export function longDate(isoDate: string, locale: Locale = DEFAULT_LOCALE): string {
  return new Intl.DateTimeFormat(INTL_LOCALES[locale], {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  }).format(new Date(`${isoDate.slice(0, 10)}T12:00:00Z`));
}

/** "US$ 35,00" / "Bs. 600,00" (Spanish); "US$ 35.00" (English) */
export function formatMoney(
  amount: string,
  currency: Currency,
  locale: Locale = DEFAULT_LOCALE,
): string {
  const value = new Intl.NumberFormat(INTL_LOCALES[locale], {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number(amount));
  return currency === 'USD' ? `US$ ${value}` : `Bs. ${value}`;
}

// --- Operating zones -------------------------------------------------------------------------

/**
 * `active`: sells trips and taxis. `coming_soon`: listed so passengers know it is coming, but
 * nothing in it can be booked. `paused`: hidden (e.g. a strike or a regulatory stop).
 */
export const ZONE_STATUSES = ['active', 'coming_soon', 'paused'] as const;
export type ZoneStatus = (typeof ZONE_STATUSES)[number];

export const ZONE_STATUS_LABELS: Record<ZoneStatus, string> = {
  active: 'Activa',
  coming_soon: 'Próximamente',
  paused: 'Pausada',
};

/**
 * A city or region the platform operates in (e.g. «Eje Casacoima – San Félix», «Maturín»).
 * Stops belong to a zone; a route's zone is the zone of its first stop. One database for all.
 */
export interface OperatingZone {
  id: string;
  name: string;
  /** Lower-case, for URLs: `san-felix`. */
  slug: string;
  status: ZoneStatus;
  /** Suggested currency for new fares in this zone. */
  defaultCurrency: Currency;
  /**
   * Platform commission (percentage, e.g. "15.00") for trips that start in this zone; null uses
   * the platform rate. A company's own override still wins.
   */
  commissionRate: string | null;
  /**
   * Minutes a held seat waits for payment for trips that start in this zone (5–60); null uses the
   * platform default (ADR-094).
   */
  holdMinutes: number | null;
  /**
   * Whether motorcycle taxis ride on demand in this zone (like a city that opens or not the moto
   * product). New zones allow them.
   */
  motorcyclesAllowed: boolean;
  /**
   * Longest stretch (km in a straight line between its two stops) a motorcycle may ride in this
   * zone; null: no limit.
   */
  motorcycleMaxKm: number | null;
  /** Centre and radius of the area; new stops inside it are assigned to the zone. */
  latitude: number | null;
  longitude: number | null;
  radiusKm: number | null;
  /** Stops assigned to the zone (admin listing only). */
  stopCount?: number;
}

export const MIN_HOLD_MINUTES = 5;
export const MAX_HOLD_MINUTES = 60;
export const MAX_MOTORCYCLE_KM = 200;

/** `POST /api/v1/admin/zones` and `PATCH /api/v1/admin/zones/:zoneId` (all optional on PATCH). */
export interface OperatingZoneInput {
  name: string;
  slug: string;
  status?: ZoneStatus;
  defaultCurrency?: Currency;
  commissionRate?: string | null;
  holdMinutes?: number | null;
  motorcyclesAllowed?: boolean;
  motorcycleMaxKm?: number | null;
  latitude?: number | null;
  longitude?: number | null;
  radiusKm?: number | null;
}

/** `GET /api/v1/stops/nearby?latitude=&longitude=&radiusKm=`: stops of active zones, nearest first. */
export interface NearbyStop extends Stop {
  distanceKm: number;
}

/** A passenger needs at least this long to change vehicles at the transfer stop (ADR-141). */
export const JOURNEY_MIN_CONNECTION_MINUTES = 45;
/** A connection that makes the passenger wait longer than this is not offered (ADR-141). */
export const JOURNEY_MAX_WAIT_MINUTES = 8 * 60;
/** Two different stops this close (in a straight line) count as one place to change (ADR-144). */
export const JOURNEY_MAX_WALK_METERS = 500;
/** A slow walk with luggage, in meters per minute: it adds to the minimum time to change. */
export const JOURNEY_WALK_METERS_PER_MINUTE = 60;

/**
 * A trip with one or two changes (ADR-141, ADR-149): ordinary departures joined at transfer stops.
 * A journey is only a suggestion: each leg is booked, paid and ticketed on its own (Trip, Booking,
 * Ticket stay per leg), and a missed leg does not move the next one.
 */
export interface JourneyChange {
  /** Where the leg before arrives. */
  at: StopSummary;
  /** Where the leg after leaves: the same stop, or a nearby one (ADR-144). */
  to: StopSummary;
  /** Straight-line meters to walk between `at` and `to`; 0 when they are the same. */
  walkMeters: number;
  /** Minutes between arriving and the next leg leaving, walk included. */
  waitMinutes: number;
}

/**
 * `GET /search/next-departure`: the first day after the searched one with a departure between the
 * same stops (ADR-156), looking at most `NEXT_DEPARTURE_DAYS` days ahead; null when there is none.
 */
export const NEXT_DEPARTURE_DAYS = 7;

export interface NextDeparture {
  date: string | null;
}

/** At most this many legs (two changes) in one journey (ADR-149). */
export const JOURNEY_MAX_LEGS = 3;

export interface Journey {
  /** Stable for the same departures: `scheduleId:serviceDate` of each leg, joined by `>`. */
  id: string;
  /** Two legs (one change) or three (two changes, ADR-149), in travel order. */
  legs: Departure[];
  /** The changes between consecutive legs: always one fewer than `legs`. */
  changes: JourneyChange[];
  /** First change, kept for app versions that predate `changes`: where the first leg arrives. */
  transfer: StopSummary;
  /** First change: where the second leg leaves (ADR-144). */
  transferTo: StopSummary;
  /** First change: meters to walk. */
  walkMeters: number;
  /** First change: minutes of waiting, walk included. */
  waitMinutes: number;
  departsAt: string;
  arrivesAt: string;
  /** From the first departure to the last arrival, waiting included. */
  totalMinutes: number;
  /** Every leg is run by the same operator (it can help with a delay). */
  sameOperator: boolean;
}
