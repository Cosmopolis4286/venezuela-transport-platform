import {
  boolean,
  date,
  integer,
  index,
  jsonb,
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
  TRANSPORT_MODES,
  type VehicleAmenity,
  VEHICLE_AVAILABILITIES,
  VEHICLE_DOCUMENT_KINDS,
  type LayoutDriver,
  type LayoutSeat,
  type VehicleBody,
} from '@vtp/shared-types';
import { timestamps, users } from '../identity/identity.schema.js';
import { organizations } from '../organizations/organizations.schema.js';

/** Bus, car or motorcycle (ADR-028). Also used by `routes.mode`. */
export const transportMode = pgEnum('transport_mode', TRANSPORT_MODES);

/** Seat map of a type of vehicle an operator runs. Validated with `layoutProblem()`. */
export const seatLayouts = pgTable(
  'seat_layouts',
  {
    id: uuid().primaryKey().defaultRandom(),
    organizationId: uuid()
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    name: text().notNull(),
    decks: smallint().notNull(),
    rows: smallint().notNull(),
    columns: smallint().notNull(),
    seats: jsonb().$type<LayoutSeat[]>().notNull(),
    /** The vehicle drawn around the seats (ADR-345); null on maps made before it existed. */
    body: text().$type<VehicleBody>(),
    /** The driver's cell, drawn as a steering wheel; null when the map has none. */
    driver: jsonb().$type<LayoutDriver>(),
    /** Denormalized `seats.length`, copied to the schedules that use the layout. */
    capacity: integer().notNull(),
    ...timestamps,
  },
  (t) => [index('seat_layouts_organization_idx').on(t.organizationId)],
);

export type SeatLayoutRow = typeof seatLayouts.$inferSelect;

/** Operational state of a vehicle (ADR-146). */
export const vehicleAvailability = pgEnum('vehicle_availability', VEHICLE_AVAILABILITIES);

/** A bus or car of an operator. Never deleted: deactivated vehicles keep their past trips. */
export const vehicles = pgTable(
  'vehicles',
  {
    id: uuid().primaryKey().defaultRandom(),
    organizationId: uuid()
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    /** `normalizePlate()`: upper case letters and digits. */
    plate: text().notNull(),
    label: text(),
    /** Fixed when the vehicle is registered; it only runs routes of the same mode. */
    mode: transportMode().notNull(),
    /** Set null if the layout is deleted (only possible while no schedule uses it). */
    seatLayoutId: uuid().references(() => seatLayouts.id, { onDelete: 'set null' }),
    active: boolean().notNull().default(true),
    /** Only `available` vehicles are assigned to trips (ADR-146). */
    availability: vehicleAvailability().notNull().default('available'),
    availabilitySince: timestamp({ withTimezone: true }),
    availabilityNote: text(),
    /**
     * The driver who owns it, for vehicles brought by independent drivers to a line the platform
     * runs (ADR-039): only they drive it. Null for the organization's own vehicles.
     */
    ownerUserId: uuid().references(() => users.id, { onDelete: 'set null' }),
    /**
     * The partner (socio) who owns the unit in a line with units of several owners (ADR-209):
     * free text, only used to split the line's earnings. Null: the line's own unit.
     */
    partnerName: text(),
    /** Shown on the vehicle's page; all optional (ADR-197). */
    brand: text(),
    model: text(),
    color: text(),
    year: integer(),
    /** What the unit offers passengers (`VEHICLE_AMENITIES`, ADR-279); plain text so adding one needs no migration. */
    amenities: text().array().$type<VehicleAmenity[]>().notNull().default([]),
    /** Boats only (ADR-202): passengers it may carry and life jackets on board. */
    passengerCapacity: integer(),
    lifeJackets: integer(),
    /** Retired from the fleet but kept with its history; hidden from lists (ADR-197). */
    archivedAt: timestamp({ withTimezone: true }),
    ...timestamps,
  },
  (t) => [
    uniqueIndex('vehicles_organization_plate_key').on(t.organizationId, t.plate),
    index('vehicles_owner_idx').on(t.ownerUserId),
  ],
);

export type VehicleRow = typeof vehicles.$inferSelect;

/** Every change of operational state: breakdown history and days out of service (ADR-146). */
export const vehicleAvailabilityLog = pgTable(
  'vehicle_availability_log',
  {
    id: uuid().primaryKey().defaultRandom(),
    vehicleId: uuid()
      .notNull()
      .references(() => vehicles.id, { onDelete: 'cascade' }),
    availability: vehicleAvailability().notNull(),
    note: text(),
    /** Null once that account was deleted. */
    actorUserId: uuid().references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('vehicle_availability_log_vehicle_idx').on(t.vehicleId, t.createdAt)],
);

export const vehicleDocumentKind = pgEnum('vehicle_document_kind', VEHICLE_DOCUMENT_KINDS);

/** One paper of a vehicle (registration, insurance, transport permit) and its last valid day. */
export const vehicleDocuments = pgTable(
  'vehicle_documents',
  {
    vehicleId: uuid()
      .notNull()
      .references(() => vehicles.id, { onDelete: 'cascade' }),
    kind: vehicleDocumentKind().notNull(),
    number: text().notNull(),
    expiresOn: date({ mode: 'string' }).notNull(),
    /** The scan or photo of the paper (ADR-161), when the operator uploaded it. */
    fileKey: text(),
    fileContentType: text(),
    updatedByUserId: uuid().references(() => users.id, { onDelete: 'set null' }),
    ...timestamps,
  },
  (t) => [primaryKey({ columns: [t.vehicleId, t.kind] })],
);

export type VehicleDocumentRow = typeof vehicleDocuments.$inferSelect;
