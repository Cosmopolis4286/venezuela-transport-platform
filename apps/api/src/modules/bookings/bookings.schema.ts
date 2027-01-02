import { sql } from 'drizzle-orm';
import {
  type AnyPgColumn,
  boolean,
  date,
  doublePrecision,
  index,
  integer,
  jsonb,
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
  BOARDING_ISSUE_KINDS,
  BOOKING_STATUSES,
  PROBLEM_KINDS,
  PROBLEM_STATUSES,
  type LayoutDriver,
  type LayoutSeat,
  type VehicleBody,
} from '@vtp/shared-types';
import { timestamps, users } from '../identity/identity.schema.js';
import { currency, routes, routeSchedules, stops } from '../network/network.schema.js';
import { vehicles } from '../fleet/fleet.schema.js';
import { identityDocumentType } from '../onboarding/onboarding.schema.js';
import { organizations } from '../organizations/organizations.schema.js';
import { tripPacks } from '../trip-packs/trip-packs.schema.js';

export const bookingStatus = pgEnum('booking_status', BOOKING_STATUSES);
/** A person with a ticket, or a free seat a passenger paid for (ADR-219). */
export const passengerKind = pgEnum('passenger_kind', ['person', 'empty']);
export const tripStatus = pgEnum('trip_status', ['scheduled', 'cancelled']);

export type TripLayout = {
  decks: number;
  rows: number;
  columns: number;
  seats: LayoutSeat[];
  body?: VehicleBody | null;
  driver?: LayoutDriver | null;
};

/** One schedule on one service date, created on the first booking. */
export const trips = pgTable(
  'trips',
  {
    id: uuid().primaryKey().defaultRandom(),
    // Restrict: a schedule with trips is paused, not deleted, so bookings keep their trip.
    scheduleId: uuid()
      .notNull()
      .references(() => routeSchedules.id, { onDelete: 'restrict' }),
    routeId: uuid()
      .notNull()
      .references(() => routes.id, { onDelete: 'restrict' }),
    organizationId: uuid()
      .notNull()
      .references(() => organizations.id, { onDelete: 'restrict' }),
    /** Date the vehicle leaves the route's origin. */
    serviceDate: date({ mode: 'string' }).notNull(),
    /** Departure from the origin. */
    departsAt: timestamp({ withTimezone: true }).notNull(),
    /** Seat map at the time of the first booking; null for schedules with only a seat count. */
    layout: jsonb().$type<TripLayout>(),
    capacity: integer().notNull(),
    status: tripStatus().notNull().default('scheduled'),
    /** Assigned by a dispatcher (`operations.dispatch`). */
    vehicleId: uuid().references(() => vehicles.id, { onDelete: 'restrict' }),
    driverUserId: uuid().references(() => users.id, { onDelete: 'restrict' }),
    /** The carrier explicitly confirmed this departure is operating. Assignment alone is not confirmation. */
    confirmedAt: timestamp({ withTimezone: true }),
    confirmedByUserId: uuid().references(() => users.id, { onDelete: 'set null' }),
    /** Marked by the assigned driver (dispatch). */
    departedAt: timestamp({ withTimezone: true }),
    arrivedAt: timestamp({ withTimezone: true }),
    /** Set when the operator cancels the departure (`status = cancelled`); shown to passengers. */
    cancellationReason: text(),
    cancelledAt: timestamp({ withTimezone: true }),
    cancelledByUserId: uuid().references(() => users.id, { onDelete: 'set null' }),
    /** The minimum of a "sale cuando se llena" schedule was reached and passengers were told (ADR-132). */
    filledNotifiedAt: timestamp({ withTimezone: true }),
    /** The dispatcher announced the departure leaves late (ADR-142); null when on time. */
    delayMinutes: integer(),
    delayReason: text(),
    delayedAt: timestamp({ withTimezone: true }),
    ...timestamps,
  },
  (t) => [
    uniqueIndex('trips_schedule_date_key').on(t.scheduleId, t.serviceDate),
    index('trips_organization_date_idx').on(t.organizationId, t.serviceDate),
    index('trips_vehicle_departs_idx').on(t.vehicleId, t.departsAt),
    index('trips_driver_departs_idx').on(t.driverUserId, t.departsAt),
    // Reliability and the day's boards read trips by date alone; the route index serves the
    // route pages and deletes of a route.
    index('trips_service_date_idx').on(t.serviceDate),
    index('trips_route_idx').on(t.routeId),
    // The driver's weekly summary reads the trips they finished in a date window.
    index('trips_driver_arrived_idx')
      .on(t.driverUserId, t.arrivedAt)
      .where(sql`${t.arrivedAt} is not null`),
  ],
);

export const bookings = pgTable(
  'bookings',
  {
    id: uuid().primaryKey().defaultRandom(),
    code: text().notNull(),
    /** Client key of the purchase attempt that made it; null for old clients (ADR-183). */
    idempotencyKey: text(),
    tripId: uuid()
      .notNull()
      .references(() => trips.id, { onDelete: 'restrict' }),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    fromStopId: uuid()
      .notNull()
      .references(() => stops.id, { onDelete: 'restrict' }),
    toStopId: uuid()
      .notNull()
      .references(() => stops.id, { onDelete: 'restrict' }),
    status: bookingStatus().notNull().default('held'),
    /** Boarding and arrival times of this passenger's segment, frozen at booking. */
    departsAt: timestamp({ withTimezone: true }).notNull(),
    arrivesAt: timestamp({ withTimezone: true }).notNull(),
    /**
     * Fare per passenger and what the passenger pays in total (fares + service fee), frozen when
     * the seats were held.
     */
    fareAmount: numeric({ precision: 12, scale: 2 }).notNull(),
    totalAmount: numeric({ precision: 12, scale: 2 }).notNull(),
    /**
     * The platform's service fee, charged on top of the fares (ADR-029), and its rate. Null on
     * bookings made before the fee existed: their commission came out of the fare.
     */
    serviceFee: numeric({ precision: 12, scale: 2 }),
    serviceFeeRate: numeric({ precision: 5, scale: 2 }),
    currency: currency().notNull(),
    expiresAt: timestamp({ withTimezone: true }),
    confirmedAt: timestamp({ withTimezone: true }),
    cancelledAt: timestamp({ withTimezone: true }),
    /**
     * Open tickets (frequency service): who validated it first. A route paid to drivers pays this
     * driver, since the day's trip has many units (ADR-032).
     */
    boardingDriverUserId: uuid().references(() => users.id, { onDelete: 'restrict' }),
    /** Free seats this booking also paid for (ADR-219): rows of `booking_passengers` of kind `empty`. */
    emptySeats: smallint().notNull().default(0),
    /** Phone or WhatsApp the buyer left to be reached (guests have no e-mail). */
    contactPhone: text(),
    /** The buyer authorized the minors of 12 to 17 who travel without an adult (ADR-247). */
    minorAuthorization: boolean().notNull().default(false),
    /**
     * Picked up at the door (ADR-054): where, as the buyer wrote it, and the phone's location if
     * shared; the surcharge per passenger is part of `fareAmount`. Erased with the account.
     */
    pickupReference: text(),
    pickupLatitude: doublePrecision(),
    pickupLongitude: doublePrecision(),
    pickupSurcharge: numeric({ precision: 12, scale: 2 }),
    /**
     * Who the service-fee invoice is for when the passenger asked for another name (ADR-031);
     * null: the first passenger. `billingIdType` is V, E, J, G or P.
     */
    billingName: text(),
    billingIdType: text(),
    billingIdNumber: text(),
    billingAddress: text(),
    /** Set when the passenger got the trip reminder (notifications), so it is sent once. */
    reminderSentAt: timestamp({ withTimezone: true }),
    /** Paid with this trip pack (one trip per seat) instead of money (ADR-028). */
    tripPackId: uuid().references(() => tripPacks.id, { onDelete: 'restrict' }),
    /** Reserved to pay the driver in cash when boarding (ADR-077); the earning exists once collected. */
    payOnBoarding: boolean().notNull().default(false),
    /** When the driver validated the ticket and so collected the cash; null until then. */
    cashCollectedAt: timestamp({ withTimezone: true }),
    /**
     * The earlier booking this one continues, when the passenger bought a journey with a change
     * (ADR-201): same person, it arrives where this one leaves. Null when it connects to nothing.
     */
    connectsFromBookingId: uuid().references((): AnyPgColumn => bookings.id, {
      onDelete: 'set null',
    }),
    /** The delay (minutes) of the earlier leg the passenger was last warned about, so they are told once. */
    connectionNoticeDelay: integer(),
    ...timestamps,
  },
  (t) => [
    uniqueIndex('bookings_code_key').on(t.code),
    index('bookings_connects_from_idx').on(t.connectsFromBookingId),
    // The same purchase attempt cannot create two bookings (ADR-183).
    uniqueIndex('bookings_idempotency_key')
      .on(t.userId, t.idempotencyKey)
      .where(sql`${t.idempotencyKey} is not null`),
    index('bookings_trip_pack_idx').on(t.tripPackId, t.status),
    index('bookings_user_idx').on(t.userId, t.createdAt),
    index('bookings_trip_status_idx').on(t.tripId, t.status),
    // «On board now» lists and the offline-ticket packs look at confirmed bookings around today.
    index('bookings_active_window_idx')
      .on(t.departsAt, t.arrivesAt)
      .where(sql`${t.status} = 'confirmed'`),
    // Cash reservations still to be collected, per passenger (the strike counter and the sweep).
    index('bookings_cash_due_idx')
      .on(t.userId, t.arrivesAt)
      .where(
        sql`${t.status} = 'confirmed' and ${t.payOnBoarding} and ${t.cashCollectedAt} is null`,
      ),
  ],
);

/** One row per seat. `active` is cleared when the booking is cancelled or expires. */
export const bookingPassengers = pgTable(
  'booking_passengers',
  {
    id: uuid().primaryKey().defaultRandom(),
    bookingId: uuid()
      .notNull()
      .references(() => bookings.id, { onDelete: 'cascade' }),
    tripId: uuid()
      .notNull()
      .references(() => trips.id, { onDelete: 'restrict' }),
    seatNumber: text().notNull(),
    /** `empty`: a free seat paid for, not a person: no ticket, PIN or boarding (ADR-219). */
    kind: passengerKind().notNull().default('person'),
    /**
     * The stretch of the route this seat is taken (ADR-163): order of the boarding and alighting
     * stops. Another passenger can take the same seat on a stretch that does not overlap. Open
     * tickets and rows from before cover the whole trip.
     */
    fromSequence: integer().notNull().default(0),
    toSequence: integer().notNull().default(1_000_000),
    firstName: text().notNull(),
    lastName: text().notNull(),
    documentType: identityDocumentType().notNull(),
    documentNumber: text().notNull(),
    /** Only given for a passenger under 18 (ADR-247); null means an adult. Erased with the rest. */
    birthDate: date({ mode: 'string' }),
    /** 4 digits the passenger says to the driver instead of the QR (ADR-052). */
    pin: text(),
    active: boolean().notNull().default(true),
    /** Set when the ticket is scanned at boarding. */
    boardedAt: timestamp({ withTimezone: true }),
    boardedByUserId: uuid().references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    // Selling a seat twice on overlapping stretches is stopped by the exclusion constraint
    // `booking_passengers_active_seat_excl` (btree_gist; written in migration 0108, not in Drizzle).
    // A PIN points to one ticket of the departure.
    uniqueIndex('booking_passengers_active_pin_key')
      .on(t.tripId, t.pin)
      .where(sql`${t.active}`),
    index('booking_passengers_booking_idx').on(t.bookingId),
    // The two unique indexes above only cover active passengers; reports and counts per trip
    // (occupancy, boarded) also read the ones that were cancelled (ADR-273).
    index('booking_passengers_trip_idx').on(t.tripId),
  ],
);

/**
 * A seat someone is filling in the form for (ADR-175): reserved for `holder` a few minutes so two
 * people do not type all their data for the same seat. Only one row per trip and seat; expired
 * rows are ignored everywhere and deleted when the next person picks on that trip.
 */
export const seatPicks = pgTable(
  'seat_picks',
  {
    tripId: uuid()
      .notNull()
      .references(() => trips.id, { onDelete: 'cascade' }),
    seatNumber: text().notNull(),
    /** Random token of the browser or phone (guests have no account yet). */
    holder: text().notNull(),
    ip: text(),
    expiresAt: timestamp({ withTimezone: true }).notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.tripId, t.seatNumber] }),
    index('seat_picks_holder_idx').on(t.tripId, t.holder),
  ],
);

export const boardingIssueKind = pgEnum('boarding_issue_kind', BOARDING_ISSUE_KINDS);

/**
 * What the boardings checked without signal showed when they reached the API (ADR-049): a ticket
 * already used by another unit or driver, or one whose booking was cancelled meanwhile. The
 * passenger rode anyway; the line reviews it in its portal.
 */
export const boardingIssues = pgTable(
  'boarding_issues',
  {
    id: uuid().primaryKey().defaultRandom(),
    organizationId: uuid()
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    passengerId: uuid()
      .notNull()
      .references(() => bookingPassengers.id, { onDelete: 'cascade' }),
    kind: boardingIssueKind().notNull(),
    /** The boarding that counted (null for `not_paid`). */
    firstBoardedAt: timestamp({ withTimezone: true }),
    firstUserId: uuid().references(() => users.id, { onDelete: 'set null' }),
    /** The boarding reported without signal. */
    secondBoardedAt: timestamp({ withTimezone: true }).notNull(),
    secondUserId: uuid().references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    // A phone that sends the same boarding again does not repeat the issue.
    uniqueIndex('boarding_issues_once_key').on(t.passengerId, t.kind, t.secondUserId),
    index('boarding_issues_organization_idx').on(t.organizationId, t.createdAt),
  ],
);

export type TripRow = typeof trips.$inferSelect;
export type BookingRow = typeof bookings.$inferSelect;
export type BookingPassengerRow = typeof bookingPassengers.$inferSelect;

/**
 * When the driver said "Llegué" at a stop of a trip (ADR-052): the passengers who board there are
 * notified once, and the driver's countdown starts from this time.
 */
export const tripStopArrivals = pgTable(
  'trip_stop_arrivals',
  {
    tripId: uuid()
      .notNull()
      .references(() => trips.id, { onDelete: 'cascade' }),
    stopId: uuid()
      .notNull()
      .references(() => stops.id, { onDelete: 'restrict' }),
    driverUserId: uuid().references(() => users.id, { onDelete: 'set null' }),
    arrivedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.tripId, t.stopId] })],
);

/**
 * The last position of a trip in course (ADR-062): one row per trip, no history. `sharing` is the
 * driver's choice for this trip (null: the route's default). Erased when the trip arrives.
 */
export const tripPositions = pgTable('trip_positions', {
  tripId: uuid()
    .primaryKey()
    .references(() => trips.id, { onDelete: 'cascade' }),
  sharing: boolean(),
  latitude: doublePrecision(),
  longitude: doublePrecision(),
  locatedAt: timestamp({ withTimezone: true }),
  /** The position before the last one: the public map shows it with a short lag (ADR-063). */
  prevLatitude: doublePrecision(),
  prevLongitude: doublePrecision(),
  prevLocatedAt: timestamp({ withTimezone: true }),
});

/**
 * A time a car left its route while sharing its position (ADR-178): when it started, the last
 * report still off the route, and the farthest it got. No coordinates are kept. Closed (`endedAt`)
 * when the car is back on the route or the trip arrives.
 */
export const tripDeviations = pgTable(
  'trip_deviations',
  {
    id: uuid().primaryKey().defaultRandom(),
    tripId: uuid()
      .notNull()
      .references(() => trips.id, { onDelete: 'cascade' }),
    startedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    lastSeenAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    endedAt: timestamp({ withTimezone: true }),
    maxMeters: integer().notNull(),
  },
  (t) => [
    // At most one open episode per trip.
    uniqueIndex('trip_deviations_open_key')
      .on(t.tripId)
      .where(sql`${t.endedAt} is null`),
    index('trip_deviations_trip_idx').on(t.tripId),
  ],
);

export const problemKind = pgEnum('problem_kind', PROBLEM_KINDS);
export const problemStatus = pgEnum('problem_status', PROBLEM_STATUSES);

/**
 * A passenger's problem report on a trip (ADR-059): overcharged, route not completed, departure
 * did not happen… One per booking. The company answers it in its portal; the platform counts them.
 */
export const problemReports = pgTable(
  'problem_reports',
  {
    id: uuid().primaryKey().defaultRandom(),
    bookingId: uuid()
      .notNull()
      .references(() => bookings.id, { onDelete: 'restrict' }),
    tripId: uuid()
      .notNull()
      .references(() => trips.id, { onDelete: 'restrict' }),
    organizationId: uuid()
      .notNull()
      .references(() => organizations.id, { onDelete: 'restrict' }),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    kind: problemKind().notNull(),
    /** What the passenger wrote; erased with the account and after two years. */
    comment: text(),
    status: problemStatus().notNull().default('open'),
    resolution: text(),
    resolvedByUserId: uuid().references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    resolvedAt: timestamp({ withTimezone: true }),
  },
  (t) => [
    uniqueIndex('problem_reports_booking_key').on(t.bookingId),
    index('problem_reports_organization_idx').on(t.organizationId, t.status, t.createdAt),
    index('problem_reports_user_idx').on(t.userId),
    index('problem_reports_trip_idx').on(t.tripId),
  ],
);

export type ProblemReportRow = typeof problemReports.$inferSelect;

/**
 * What the company and the passenger write to each other on a report once it is answered
 * (ADR-345). The first report text stays in `problem_reports.comment`. Text goes after two years.
 */
export const problemReportMessages = pgTable(
  'problem_report_messages',
  {
    id: uuid().primaryKey().defaultRandom(),
    reportId: uuid()
      .notNull()
      .references(() => problemReports.id, { onDelete: 'cascade' }),
    fromCompany: boolean().notNull(),
    authorUserId: uuid().references(() => users.id, { onDelete: 'set null' }),
    body: text().notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('problem_report_messages_report_idx').on(t.reportId, t.createdAt)],
);

/**
 * A passenger the dispatcher writes down at the terminal who has no booking (ADR-319): the paper
 * "listín", kept with the trip's manifest. It holds no seat, ticket or money. A mistaken line is
 * voided, never deleted. Personal data is erased with the booking passengers' (retention).
 */
export const tripWalkIns = pgTable(
  'trip_walk_ins',
  {
    id: uuid().primaryKey().defaultRandom(),
    organizationId: uuid()
      .notNull()
      .references(() => organizations.id, { onDelete: 'restrict' }),
    tripId: uuid()
      .notNull()
      .references(() => trips.id, { onDelete: 'restrict' }),
    firstName: text().notNull(),
    lastName: text().notNull(),
    documentType: identityDocumentType(),
    documentNumber: text(),
    fromStopId: uuid().references(() => stops.id, { onDelete: 'restrict' }),
    toStopId: uuid().references(() => stops.id, { onDelete: 'restrict' }),
    recordedByUserId: uuid().references(() => users.id, { onDelete: 'set null' }),
    voidedAt: timestamp({ withTimezone: true }),
    voidReason: text(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('trip_walk_ins_trip_idx').on(t.tripId, t.createdAt)],
);

export type TripWalkInRow = typeof tripWalkIns.$inferSelect;

/**
 * The private link a passenger shares so a relative can follow a paid trip without an account.
 * One per booking; switched off by the passenger (`revokedAt`) and dead once the trip arrives.
 */
export const bookingFollowLinks = pgTable(
  'booking_follow_links',
  {
    id: uuid().primaryKey().defaultRandom(),
    bookingId: uuid()
      .notNull()
      .references(() => bookings.id, { onDelete: 'cascade' }),
    /** 144 random bits: the secret of the link. */
    token: text().notNull(),
    revokedAt: timestamp({ withTimezone: true }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('booking_follow_links_booking_key').on(t.bookingId),
    uniqueIndex('booking_follow_links_token_key').on(t.token),
  ],
);
