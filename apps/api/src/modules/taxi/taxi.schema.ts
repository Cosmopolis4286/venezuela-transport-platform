import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  doublePrecision,
  index,
  integer,
  numeric,
  pgEnum,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import {
  TAXI_CHANNELS,
  TAXI_DIRECTIONS,
  TAXI_RIDE_KINDS,
  TAXI_RIDE_STATUSES,
} from '@vtp/shared-types';
import { transportMode, vehicles } from '../fleet/fleet.schema.js';
import { timestamps, users } from '../identity/identity.schema.js';
import { currency, operatingZones, stops } from '../network/network.schema.js';
import { organizations } from '../organizations/organizations.schema.js';
import { tripPacks } from '../trip-packs/trip-packs.schema.js';

export const taxiDirection = pgEnum('taxi_direction', TAXI_DIRECTIONS);
export const taxiRideStatus = pgEnum('taxi_ride_status', TAXI_RIDE_STATUSES);
export const taxiRideKind = pgEnum('taxi_ride_kind', TAXI_RIDE_KINDS);
export const taxiChannel = pgEnum('taxi_channel', TAXI_CHANNELS);

/**
 * A line's fixed fare to ride on demand between two stops of a zone, either way (ADR-028).
 * The stops are stored in id order (`stop_a_id < stop_b_id`) so each stretch has one row per mode.
 */
export const onDemandFares = pgTable(
  'on_demand_fares',
  {
    organizationId: uuid()
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    zoneId: uuid()
      .notNull()
      .references(() => operatingZones.id, { onDelete: 'restrict' }),
    stopAId: uuid()
      .notNull()
      .references(() => stops.id, { onDelete: 'restrict' }),
    stopBId: uuid()
      .notNull()
      .references(() => stops.id, { onDelete: 'restrict' }),
    mode: transportMode().notNull(),
    amount: numeric({ precision: 12, scale: 2 }).notNull(),
    currency: currency().notNull(),
    ...timestamps,
  },
  (t) => [
    primaryKey({ columns: [t.organizationId, t.stopAId, t.stopBId, t.mode] }),
    index('on_demand_fares_stretch_idx').on(t.stopAId, t.stopBId, t.mode),
    check('on_demand_fares_order_check', sql`${t.stopAId} < ${t.stopBId}`),
    check('on_demand_fares_amount_check', sql`${t.amount} > 0`),
  ],
);

/** Terminals where a taxi line picks up and drops off passengers. */
export const taxiServiceAreas = pgTable(
  'taxi_service_areas',
  {
    organizationId: uuid()
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    stopId: uuid()
      .notNull()
      .references(() => stops.id, { onDelete: 'restrict' }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.organizationId, t.stopId] }),
    index('taxi_service_areas_stop_idx').on(t.stopId),
  ],
);

/** A taxi ride to or from a terminal. Line, driver, vehicle and fare are set when accepted. */
export const taxiRides = pgTable(
  'taxi_rides',
  {
    id: uuid().primaryKey().defaultRandom(),
    passengerUserId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    kind: taxiRideKind().notNull().default('terminal'),
    /** Terminal rides. */
    terminalStopId: uuid().references(() => stops.id, { onDelete: 'restrict' }),
    direction: taxiDirection(),
    /** Stretch rides (ADR-028): two stops of a zone, the vehicle, and maybe a set time. */
    fromStopId: uuid().references(() => stops.id, { onDelete: 'restrict' }),
    toStopId: uuid().references(() => stops.id, { onDelete: 'restrict' }),
    zoneId: uuid().references(() => operatingZones.id, { onDelete: 'restrict' }),
    mode: transportMode().notNull().default('car'),
    scheduledFor: timestamp({ withTimezone: true }),
    /** Stretch rides paid with this trip pack: one trip per passenger, spent when asked. */
    tripPackId: uuid().references(() => tripPacks.id, { onDelete: 'restrict' }),
    /** Paid with a pack: the code the passenger tells the driver at pickup (4 digits). */
    pickupCode: text(),
    pickupCodeAttempts: smallint().notNull().default(0),
    address: text().notNull(),
    notes: text(),
    passengers: smallint().notNull(),
    contactPhone: text(),
    /** Where the passenger shared their location when asking (ADR-165); cleared when the ride ends. */
    passengerLatitude: doublePrecision(),
    passengerLongitude: doublePrecision(),
    status: taxiRideStatus().notNull().default('requested'),
    expiresAt: timestamp({ withTimezone: true }).notNull(),
    /** Set when the passenger was told nobody took the request (ADR-164), so it is told once. */
    expiredNoticeAt: timestamp({ withTimezone: true }),
    /** When the passenger was told nobody had taken the request after a few minutes (ADR-321). */
    noDriverNoticeAt: timestamp({ withTimezone: true }),
    organizationId: uuid().references(() => organizations.id, { onDelete: 'restrict' }),
    driverUserId: uuid().references(() => users.id, { onDelete: 'restrict' }),
    vehicleId: uuid().references(() => vehicles.id, { onDelete: 'restrict' }),
    fareAmount: numeric({ precision: 12, scale: 2 }),
    fareCurrency: currency(),
    acceptedAt: timestamp({ withTimezone: true }),
    pickedUpAt: timestamp({ withTimezone: true }),
    completedAt: timestamp({ withTimezone: true }),
    /** BCV bolívares per dollar the day it was completed, filled by the database (ADR-194). */
    vesPerUsd: numeric({ precision: 18, scale: 6 }),
    cancelledAt: timestamp({ withTimezone: true }),
    /**
     * When the request was offered to every online driver of its lines (ADR-041); null while it
     * is still offered only to the nearby ones.
     */
    widenedAt: timestamp({ withTimezone: true }),
    /** WhatsApp rides (ADR-037): asked for by staff, followed with a secret link. */
    channel: taxiChannel().notNull().default('app'),
    trackingToken: text(),
    /** A read-only link the passenger shares with people they trust (ADR-043). */
    shareToken: text(),
    /** The passenger's rating of the finished ride, once. */
    rating: smallint(),
    ratingComment: text(),
    ratedAt: timestamp({ withTimezone: true }),
    /** What the driver gave the passenger, once (ADR-073). */
    passengerRating: smallint(),
    passengerRatingComment: text(),
    passengerRatedAt: timestamp({ withTimezone: true }),
    /** "¿Todo bien?" asked of a passenger whose ride runs long, and when they answered (ADR-230). */
    checkinSentAt: timestamp({ withTimezone: true }),
    checkinAnsweredAt: timestamp({ withTimezone: true }),
    ...timestamps,
  },
  (t) => [
    uniqueIndex('taxi_rides_tracking_token_key')
      .on(t.trackingToken)
      .where(sql`${t.trackingToken} is not null`),
    uniqueIndex('taxi_rides_share_token_key')
      .on(t.shareToken)
      .where(sql`${t.shareToken} is not null`),
    check('taxi_rides_rating_check', sql`${t.rating} is null or ${t.rating} between 1 and 5`),
    check(
      'taxi_rides_passenger_rating_check',
      sql`${t.passengerRating} is null or ${t.passengerRating} between 1 and 5`,
    ),
    // One open ride per passenger, one active ride per driver and per vehicle.
    uniqueIndex('taxi_rides_passenger_open_key')
      .on(t.passengerUserId)
      .where(sql`${t.status} in ('requested', 'accepted', 'in_progress')`),
    // A ride booked for later does not keep its driver or vehicle busy until pickup.
    uniqueIndex('taxi_rides_driver_active_key')
      .on(t.driverUserId)
      .where(
        sql`${t.status} = 'in_progress' or (${t.status} = 'accepted' and ${t.scheduledFor} is null)`,
      ),
    uniqueIndex('taxi_rides_vehicle_active_key')
      .on(t.vehicleId)
      .where(
        sql`${t.status} = 'in_progress' or (${t.status} = 'accepted' and ${t.scheduledFor} is null)`,
      ),
    index('taxi_rides_terminal_status_idx').on(t.terminalStopId, t.status, t.createdAt),
    index('taxi_rides_organization_idx').on(t.organizationId, t.createdAt),
    index('taxi_rides_passenger_idx').on(t.passengerUserId, t.createdAt),
    index('taxi_rides_stretch_status_idx').on(t.fromStopId, t.toStopId, t.status),
    // The guest behind a WhatsApp phone (staff asking again for the same person).
    index('taxi_rides_whatsapp_phone_idx')
      .on(t.contactPhone, t.createdAt)
      .where(sql`${t.channel} = 'whatsapp'`),
    check('taxi_rides_passengers_check', sql`${t.passengers} between 1 and 6`),
    check(
      'taxi_rides_kind_check',
      sql`(${t.kind} = 'terminal' and ${t.terminalStopId} is not null and ${t.direction} is not null) or (${t.kind} = 'stretch' and ${t.fromStopId} is not null and ${t.toStopId} is not null and ${t.zoneId} is not null)`,
    ),
    check(
      'taxi_rides_taken_check',
      // Taken rides always name the line, driver, vehicle and fare.
      sql`${t.status} in ('requested', 'expired', 'cancelled') or (${t.organizationId} is not null and ${t.driverUserId} is not null and ${t.vehicleId} is not null and ${t.fareAmount} is not null and ${t.fareCurrency} is not null)`,
    ),
  ],
);

/**
 * A stretch ride the passenger cancelled late, after a line took it: they owe the line part of
 * its fare, paid in cash to the driver of their next taxi or motorcycle ride. `charged_ride_id`
 * is that ride, set when it is completed (the ledger records it then).
 */
export const rideCancellationFees = pgTable(
  'ride_cancellation_fees',
  {
    id: uuid().primaryKey().defaultRandom(),
    cancelledRideId: uuid()
      .notNull()
      .unique()
      .references(() => taxiRides.id, { onDelete: 'restrict' }),
    passengerUserId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    /** The line that went out: the fee is its. */
    organizationId: uuid()
      .notNull()
      .references(() => organizations.id, { onDelete: 'restrict' }),
    amount: numeric({ precision: 12, scale: 2 }).notNull(),
    currency: currency().notNull(),
    chargedRideId: uuid().references(() => taxiRides.id, { onDelete: 'restrict' }),
    chargedAt: timestamp({ withTimezone: true }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('ride_cancellation_fees_pending_idx')
      .on(t.passengerUserId)
      .where(sql`${t.chargedAt} is null`),
    check('ride_cancellation_fees_amount_check', sql`${t.amount} > 0`),
    check(
      'ride_cancellation_fees_charged_check',
      sql`(${t.chargedAt} is null) = (${t.chargedRideId} is null)`,
    ),
  ],
);

export type TaxiRideRow = typeof taxiRides.$inferSelect;

/**
 * Emergency alerts (SOS) from a ride (ADR-043): who pressed it and where the driver was; the
 * platform team marks them attended with what they did. One open alert per ride and person.
 */
export const safetyIncidents = pgTable(
  'safety_incidents',
  {
    id: uuid().primaryKey().defaultRandom(),
    rideId: uuid()
      .notNull()
      .references(() => taxiRides.id, { onDelete: 'cascade' }),
    reporterUserId: uuid()
      .notNull()
      .references(() => users.id),
    reporterRole: text({ enum: ['passenger', 'driver'] }).notNull(),
    /** Raised by the platform because a passenger did not answer a safety check-in (ADR-230). */
    automatic: boolean().notNull().default(false),
    latitude: doublePrecision(),
    longitude: doublePrecision(),
    /** Someone on the team took it (ADR-287): the reminders stop and the others see who. */
    claimedAt: timestamp({ withTimezone: true }),
    claimedBy: uuid().references(() => users.id, { onDelete: 'set null' }),
    /** The last reminder to all platform staff because nobody took it, and how many were sent. */
    escalatedAt: timestamp({ withTimezone: true }),
    escalations: integer().notNull().default(0),
    resolvedAt: timestamp({ withTimezone: true }),
    resolvedBy: uuid().references(() => users.id, { onDelete: 'set null' }),
    resolvedNotes: text(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('safety_incidents_open_key')
      .on(t.rideId, t.reporterUserId)
      .where(sql`${t.resolvedAt} is null`),
    index('safety_incidents_created_idx').on(t.createdAt),
    index('safety_incidents_unclaimed_idx')
      .on(t.createdAt)
      .where(sql`${t.resolvedAt} is null and ${t.claimedAt} is null`),
  ],
);

export type SafetyIncidentRow = typeof safetyIncidents.$inferSelect;
export type OnDemandFareRow = typeof onDemandFares.$inferSelect;
/**
 * A driver gave back an accepted ride (ADR-083). `late` ones count toward the cooldown; on the
 * platform's own line a late release of a stretch ride also carries the fee the driver owes.
 */
export const taxiDriverReleases = pgTable(
  'taxi_driver_releases',
  {
    id: uuid().primaryKey().defaultRandom(),
    rideId: uuid()
      .notNull()
      .references(() => taxiRides.id, { onDelete: 'restrict' }),
    driverUserId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    organizationId: uuid()
      .notNull()
      .references(() => organizations.id, { onDelete: 'restrict' }),
    late: boolean().notNull(),
    feeAmount: numeric({ precision: 12, scale: 2 }),
    feeCurrency: currency(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('taxi_driver_releases_driver_idx').on(t.driverUserId, t.createdAt)],
);

export type RideCancellationFeeRow = typeof rideCancellationFees.$inferSelect;

/**
 * Whether a taxi or motorcycle driver is taking requests ("en línea"). Online while `online_since`
 * is set and the app checked in within `DRIVER_ONLINE_TIMEOUT_MINUTES` (each look at the board
 * counts); otherwise offline. Only online drivers see, accept and hear about requests.
 */
export const driverPresence = pgTable(
  'driver_presence',
  {
    userId: uuid()
      .primaryKey()
      .references(() => users.id, { onDelete: 'cascade' }),
    onlineSince: timestamp({ withTimezone: true }),
    lastSeenAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    /**
     * The last position the app sent while online (ADR-041): no history is kept, and it is erased
     * when the driver goes offline.
     */
    latitude: doublePrecision(),
    longitude: doublePrecision(),
    locatedAt: timestamp({ withTimezone: true }),
  },
  (t) => [
    index('driver_presence_online_idx')
      .on(t.lastSeenAt)
      .where(sql`${t.onlineSince} is not null`),
  ],
);

/**
 * Driver quality (ADR-044): warnings for a low average, alerts to a line's owners, and
 * suspensions from the platform's independent drivers' line until the team lifts them.
 */
export const driverQualityActions = pgTable(
  'driver_quality_actions',
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: uuid()
      .notNull()
      .references(() => users.id),
    organizationId: uuid()
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    kind: text({ enum: ['warning', 'suspension', 'line_alert'] }).notNull(),
    average: doublePrecision(),
    ratings: smallint().notNull(),
    liftedAt: timestamp({ withTimezone: true }),
    liftedBy: uuid().references(() => users.id, { onDelete: 'set null' }),
    liftNotes: text(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('driver_quality_active_suspension_key')
      .on(t.userId, t.organizationId)
      .where(sql`${t.kind} = 'suspension' and ${t.liftedAt} is null`),
    index('driver_quality_user_idx').on(t.userId, t.createdAt),
  ],
);

export type DriverQualityActionRow = typeof driverQualityActions.$inferSelect;

/**
 * "Hoy voy a Tucupita" (ADR-322): a driver says they will go from one stop to another at a time.
 * Passengers asking for the stretch see it; it carries no price (the line's fare applies) and
 * promises nothing. Visible until a little after the time, or until the driver cancels.
 */
export const driverAnnouncements = pgTable(
  'driver_announcements',
  {
    id: uuid().primaryKey().defaultRandom(),
    driverUserId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    fromStopId: uuid()
      .notNull()
      .references(() => stops.id, { onDelete: 'restrict' }),
    toStopId: uuid()
      .notNull()
      .references(() => stops.id, { onDelete: 'restrict' }),
    mode: transportMode().notNull(),
    departsAt: timestamp({ withTimezone: true }).notNull(),
    cancelledAt: timestamp({ withTimezone: true }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('driver_announcements_driver_idx').on(t.driverUserId, t.departsAt),
    index('driver_announcements_stretch_idx').on(t.fromStopId, t.toStopId, t.departsAt),
    check('driver_announcements_stops_check', sql`${t.fromStopId} <> ${t.toStopId}`),
  ],
);
