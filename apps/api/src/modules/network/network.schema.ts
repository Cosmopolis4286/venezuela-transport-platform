import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  date,
  geometry,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  primaryKey,
  smallint,
  text,
  time,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import {
  CURRENCIES,
  PAYEES,
  ROUTE_SCOPES,
  ROUTE_STATUSES,
  SERVICE_CLASSES,
  STOP_KINDS,
  STOP_PROPOSAL_STATUSES,
  ZONE_STATUSES,
  type VehicleAmenity,
} from '@vtp/shared-types';
import { timestamps, users } from '../identity/identity.schema.js';
import { seatLayouts, transportMode } from '../fleet/fleet.schema.js';
import { organizations } from '../organizations/organizations.schema.js';

export const stopKind = pgEnum('stop_kind', STOP_KINDS);
export const routeStatus = pgEnum('route_status', ROUTE_STATUSES);
export const currency = pgEnum('currency', CURRENCIES);
export const serviceClass = pgEnum('service_class', SERVICE_CLASSES);
export const zoneStatus = pgEnum('zone_status', ZONE_STATUSES);
export const routeScope = pgEnum('route_scope', ROUTE_SCOPES);
export const payee = pgEnum('payee', PAYEES);

/**
 * Cities or regions the platform operates in (ADR-028). Everything stays in one database; a zone
 * only decides whether its stops sell, their default currency and an optional commission.
 */
export const operatingZones = pgTable(
  'operating_zones',
  {
    id: uuid().primaryKey().defaultRandom(),
    name: text().notNull(),
    slug: text().notNull(),
    status: zoneStatus().notNull().default('coming_soon'),
    defaultCurrency: currency().notNull().default('USD'),
    /** Percentage, e.g. 15.00; null uses the platform rate. */
    commissionRate: numeric({ precision: 5, scale: 2 }),
    /** Centre of the area (WGS 84) and its radius: new stops inside are assigned to the zone. */
    center: geometry({ type: 'point', mode: 'xy', srid: 4326 }),
    radiusKm: integer(),
    /** Minutes a held seat waits for payment in this zone (ADR-094); null uses the platform default. */
    holdMinutes: integer(),
    /** Whether motorcycle taxis ride on demand here, and the longest stretch they may (km). */
    motorcyclesAllowed: boolean().notNull().default(true),
    motorcycleMaxKm: integer(),
    ...timestamps,
  },
  (t) => [
    uniqueIndex('operating_zones_name_key').on(sql`lower(${t.name})`),
    uniqueIndex('operating_zones_slug_key').on(t.slug),
    check(
      'operating_zones_commission_range',
      sql`${t.commissionRate} is null or (${t.commissionRate} >= 0 and ${t.commissionRate} <= 100)`,
    ),
    check(
      'operating_zones_motorcycle_km',
      sql`${t.motorcycleMaxKm} is null or ${t.motorcycleMaxKm} between 1 and 200`,
    ),
    check(
      'operating_zones_hold_minutes',
      sql`${t.holdMinutes} is null or ${t.holdMinutes} between 5 and 60`,
    ),
    check(
      'operating_zones_area',
      sql`(${t.center} is null) = (${t.radiusKm} is null) and (${t.radiusKm} is null or ${t.radiusKm} between 1 and 500)`,
    ),
  ],
);

/** Terminals and roadside stops. Shared reference data curated by platform staff. */
export const stops = pgTable(
  'stops',
  {
    id: uuid().primaryKey().defaultRandom(),
    kind: stopKind().notNull(),
    name: text().notNull(),
    city: text().notNull(),
    state: text().notNull(),
    address: text(),
    /** WGS 84 point (x = longitude, y = latitude). */
    location: geometry({ type: 'point', mode: 'xy', srid: 4326 }),
    operatorOrganizationId: uuid().references(() => organizations.id, { onDelete: 'set null' }),
    active: boolean().notNull().default(true),
    /** Null = not assigned to a zone yet (sells as if its zone were active). */
    zoneId: uuid().references(() => operatingZones.id, { onDelete: 'set null' }),
    /** Made for a locality a driver proposed and VTP has not decided yet (ADR-321). */
    provisional: boolean().notNull().default(false),
    ...timestamps,
  },
  (t) => [
    index('stops_zone_idx').on(t.zoneId),
    uniqueIndex('stops_name_city_key').on(sql`lower(${t.name})`, sql`lower(${t.city})`),
    index('stops_location_idx').using('gist', t.location),
    // «Near me» searches compare distances in meters (`location::geography`); the plain geometry
    // index above cannot serve a cast, this one can.
    index('stops_location_geography_idx').using('gist', sql`(${t.location}::geography)`),
  ],
);

/** A line run by a bus company or taxi line: an ordered list of stops. */
export const routes = pgTable(
  'routes',
  {
    id: uuid().primaryKey().defaultRandom(),
    organizationId: uuid()
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    name: text().notNull(),
    /** Bus, car or motorcycle (ADR-028); fixed when the route is created. */
    mode: transportMode().notNull(),
    status: routeStatus().notNull().default('draft'),
    /** Interurban routes pay the line, suburban ones the driver, unless `payee_override` (ADR-030). */
    scope: routeScope().notNull().default('interurban'),
    payeeOverride: payee(),
    /** Extra per passenger to be picked up at the door (ADR-054); null: not offered. */
    doorPickupSurcharge: numeric({ precision: 12, scale: 2 }),
    /** Kilometers of the route, written by the company; feeds the fare suggestion (ADR-200). */
    distanceKm: numeric({ precision: 7, scale: 1 }),
    /** Its drivers may publish departures with "Voy saliendo" (ADR-056). */
    driverDepartures: boolean().notNull().default(false),
    /** "Sin servicio" (ADR-058): why the line says the route is not running, and since when. */
    serviceNoticeReason: text(),
    serviceNoticeAt: timestamp({ withTimezone: true }),
    /** Who sees its cars on a map, and how its drivers share their position (ADR-062). */
    liveMap: text().notNull().default('off'),
    liveSharing: text().notNull().default('auto'),
    createdBy: uuid().references(() => users.id, { onDelete: 'set null' }),
    ...timestamps,
  },
  (t) => [
    index('routes_organization_idx').on(t.organizationId, t.status),
    check('routes_distance_km_check', sql`${t.distanceKm} is null or ${t.distanceKm} > 0`),
    check('routes_live_map_check', sql`${t.liveMap} in ('off', 'public', 'ticket_holders')`),
    check('routes_live_sharing_check', sql`${t.liveSharing} in ('auto', 'driver')`),
  ],
);

/**
 * The line a route follows on the map (ADR-301), loaded by the company from a GPX or GeoJSON file
 * and simplified: one row per route, `[latitude, longitude]` pairs in travel order. The file itself
 * is not kept. It is only drawn; nothing else depends on it.
 */
export const routeGeometries = pgTable('route_geometries', {
  routeId: uuid()
    .primaryKey()
    .references(() => routes.id, { onDelete: 'cascade' }),
  points: jsonb().$type<[number, number][]>().notNull(),
  pointCount: integer().notNull(),
  lengthKm: numeric({ precision: 7, scale: 1 }).notNull(),
  updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
});

export const routeStops = pgTable(
  'route_stops',
  {
    routeId: uuid()
      .notNull()
      .references(() => routes.id, { onDelete: 'cascade' }),
    stopId: uuid()
      .notNull()
      .references(() => stops.id, { onDelete: 'restrict' }),
    sequence: smallint().notNull(),
    minutesFromOrigin: integer().notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.routeId, t.sequence] }),
    uniqueIndex('route_stops_route_stop_key').on(t.routeId, t.stopId),
    // Search starts from a stop.
    index('route_stops_stop_idx').on(t.stopId),
    check('route_stops_minutes_check', sql`${t.minutesFromOrigin} >= 0`),
  ],
);

/** Price between two stops of a route, in the direction of travel. */
export const routeFares = pgTable(
  'route_fares',
  {
    routeId: uuid()
      .notNull()
      .references(() => routes.id, { onDelete: 'cascade' }),
    fromStopId: uuid()
      .notNull()
      .references(() => stops.id, { onDelete: 'restrict' }),
    toStopId: uuid()
      .notNull()
      .references(() => stops.id, { onDelete: 'restrict' }),
    amount: numeric({ precision: 12, scale: 2 }).notNull(),
    currency: currency().notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.routeId, t.fromStopId, t.toStopId] }),
    check('route_fares_amount_check', sql`${t.amount} > 0`),
  ],
);

/** A recurring departure from the route's origin, in Venezuelan local time. */
export const routeSchedules = pgTable(
  'route_schedules',
  {
    id: uuid().primaryKey().defaultRandom(),
    routeId: uuid()
      .notNull()
      .references(() => routes.id, { onDelete: 'cascade' }),
    departureTime: time().notNull(),
    /** 0 = Sunday … 6 = Saturday. */
    daysOfWeek: smallint().array().notNull(),
    validFrom: date({ mode: 'string' }).notNull(),
    validUntil: date({ mode: 'string' }),
    serviceClass: serviceClass().notNull(),
    /** What the line promises on this service (ADR-282); text, not enum, so a new one needs no migration. */
    amenities: text().array().$type<VehicleAmenity[]>().notNull().default([]),
    seats: integer().notNull(),
    /** When set, `seats` mirrors the layout's capacity. */
    seatLayoutId: uuid().references(() => seatLayouts.id, { onDelete: 'restrict' }),
    /** Frequency service: a unit every N minutes until `lastDepartureTime` (open tickets). */
    headwayMinutes: smallint(),
    lastDepartureTime: time(),
    /** "Sale cuando se llena" (ADR-132): leaves once this many passengers have paid; null: fixed time. */
    minPassengers: smallint(),
    /** A passenger may pay the free seats to leave now (ADR-219); null percent: the platform's. */
    allowEmptySeats: boolean().notNull().default(false),
    emptySeatsPercent: smallint(),
    active: boolean().notNull().default(true),
    /** A one-day departure a driver published with "Voy saliendo" (ADR-056). */
    publishedByUserId: uuid().references(() => users.id, { onDelete: 'set null' }),
    ...timestamps,
  },
  (t) => [
    index('route_schedules_route_idx').on(t.routeId),
    check(
      'route_schedules_min_passengers_check',
      sql`${t.minPassengers} is null or (${t.minPassengers} between 2 and ${t.seats} and ${t.headwayMinutes} is null)`,
    ),
    check(
      'route_schedules_empty_seats_check',
      sql`(not ${t.allowEmptySeats} or (${t.seats} <= 8 and ${t.headwayMinutes} is null)) and (${t.emptySeatsPercent} is null or ${t.emptySeatsPercent} between 50 and 100)`,
    ),
    check('route_schedules_seats_check', sql`${t.seats} between 1 and 100`),
    check(
      'route_schedules_validity_check',
      sql`${t.validUntil} is null or ${t.validUntil} >= ${t.validFrom}`,
    ),
    check(
      'route_schedules_frequency_check',
      sql`(${t.headwayMinutes} is null and ${t.lastDepartureTime} is null) or (${t.headwayMinutes} between 3 and 180 and ${t.lastDepartureTime} >= ${t.departureTime} and ${t.seatLayoutId} is null)`,
    ),
  ],
);

/**
 * A day a route, or one of its schedules, does not run (ADR-085). `schedule_id` null closes every
 * departure of the route; `serviceDate` is the day the vehicle leaves the origin.
 */
export const routeClosures = pgTable(
  'route_closures',
  {
    id: uuid().primaryKey().defaultRandom(),
    routeId: uuid()
      .notNull()
      .references(() => routes.id, { onDelete: 'cascade' }),
    scheduleId: uuid().references(() => routeSchedules.id, { onDelete: 'cascade' }),
    serviceDate: date({ mode: 'string' }).notNull(),
    reason: text().notNull(),
    createdBy: uuid().references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('route_closures_route_date_idx').on(t.routeId, t.serviceDate),
    unique('route_closures_day_key').on(t.routeId, t.scheduleId, t.serviceDate).nullsNotDistinct(),
  ],
);
export type RouteClosureRow = typeof routeClosures.$inferSelect;

export type StopRow = typeof stops.$inferSelect;
export type OperatingZoneRow = typeof operatingZones.$inferSelect;
export type RouteRow = typeof routes.$inferSelect;
export type RouteStopRow = typeof routeStops.$inferSelect;
export type RouteFareRow = typeof routeFares.$inferSelect;
export type RouteScheduleRow = typeof routeSchedules.$inferSelect;

/**
 * The official fare of a stretch for a vehicle type, in US$ (ADR-060). The stops are stored in a
 * fixed order (`stopAId` < `stopBId`): it applies in both directions.
 */
export const officialFares = pgTable(
  'official_fares',
  {
    id: uuid().primaryKey().defaultRandom(),
    stopAId: uuid()
      .notNull()
      .references(() => stops.id, { onDelete: 'restrict' }),
    stopBId: uuid()
      .notNull()
      .references(() => stops.id, { onDelete: 'restrict' }),
    mode: transportMode().notNull(),
    amount: numeric({ precision: 12, scale: 2 }).notNull(),
    note: text(),
    updatedByUserId: uuid().references(() => users.id, { onDelete: 'set null' }),
    ...timestamps,
  },
  (t) => [
    uniqueIndex('official_fares_stretch_key').on(t.stopAId, t.stopBId, t.mode),
    check('official_fares_stops_check', sql`${t.stopAId} < ${t.stopBId}`),
    check('official_fares_amount_check', sql`${t.amount} > 0`),
  ],
);

export type OfficialFareRow = typeof officialFares.$inferSelect;

/**
 * A locality an independent driver proposed because it is not in the catalog (ADR-320): the point
 * they marked on a map, reviewed by VTP. Approving creates the `stops` row (`stop_id`); merging
 * points at one that already existed.
 */
export const stopProposals = pgTable(
  'stop_proposals',
  {
    id: uuid().primaryKey().defaultRandom(),
    proposedBy: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    name: text().notNull(),
    city: text().notNull(),
    state: text().notNull(),
    address: text(),
    /** WGS 84 point (x = longitude, y = latitude). */
    location: geometry({ type: 'point', mode: 'xy', srid: 4326 }).notNull(),
    note: text(),
    status: text({ enum: STOP_PROPOSAL_STATUSES }).notNull().default('pending'),
    reviewNote: text(),
    stopId: uuid().references(() => stops.id, { onDelete: 'set null' }),
    reviewedBy: uuid().references(() => users.id, { onDelete: 'set null' }),
    reviewedAt: timestamp({ withTimezone: true }),
    ...timestamps,
  },
  (t) => [
    index('stop_proposals_status_idx').on(t.status, t.createdAt),
    index('stop_proposals_user_idx').on(t.proposedBy, t.status),
    index('stop_proposals_location_idx').using('gist', t.location),
  ],
);

export type StopProposalRow = typeof stopProposals.$inferSelect;
