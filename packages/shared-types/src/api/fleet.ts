import { SHARED_MESSAGES } from '../i18n/shared-messages.js';
import type { TransportMode } from './network.js';

/**
 * Seat layouts: the seat map of a type of vehicle an operator runs (a 2-2 coach, a 2-1 sleeper,
 * a double-decker, a por puesto car). Schedules reference a layout so passengers can pick seats.
 *
 * A layout is a grid per deck. Cells without a seat are aisle or empty space; the UI draws them
 * as gaps. Seat numbers are what is printed on the bus and on the ticket.
 */

export const SEAT_LAYOUT_LIMITS = {
  maxDecks: 2,
  maxRows: 20,
  minColumns: 2,
  maxColumns: 6,
  maxSeats: 100,
} as const;

/**
 * The shape drawn around a seat map (ADR-344): a car, a pickup-style SUV, a van or minibus, a
 * coach. Only the drawing changes (outline, wheels, where the steering wheel is); the seats are
 * what the grid says. Old maps have none: `effectiveBody` guesses it from their size.
 */
export const VEHICLE_BODIES = ['car', 'suv', 'van', 'bus'] as const;
export type VehicleBody = (typeof VEHICLE_BODIES)[number];

export const VEHICLE_BODY_LABELS: Record<VehicleBody, string> = {
  car: 'Carro',
  suv: 'Camioneta / SUV',
  van: 'Van / minibús',
  bus: 'Autobús',
};

/** Where the driver sits: a cell of the lower deck that is not sold (cars, SUVs and vans). */
export interface LayoutDriver {
  row: number;
  column: number;
}

export interface LayoutSeat {
  /** Printed seat number, e.g. `"12"` or `"A3"` (1–4 letters or digits). */
  number: string;
  /** 0 = lower (or only) deck, 1 = upper deck. */
  deck: number;
  /** 0-based, front to back. */
  row: number;
  /** 0-based, left to right as seen facing forward. */
  column: number;
}

export interface SeatLayout {
  id: string;
  organizationId: string;
  name: string;
  decks: number;
  rows: number;
  columns: number;
  seats: LayoutSeat[];
  /** The vehicle drawn around the seats; null on maps made before it existed (ADR-344). */
  body?: VehicleBody | null;
  /** The driver's cell; null when the map has none (a coach draws the cab in front instead). */
  driver?: LayoutDriver | null;
  /** Number of seats. */
  capacity: number;
  /** Schedules using this layout. A layout in use cannot be deleted. */
  scheduleCount: number;
  createdAt: string;
}

/** `POST /organizations/:id/seat-layouts` and `PATCH …/:layoutId` (all optional on PATCH). */
export interface SeatLayoutInput {
  name: string;
  decks: number;
  rows: number;
  columns: number;
  seats: LayoutSeat[];
  body?: VehicleBody | null;
  driver?: LayoutDriver | null;
}

/** What the screens draw: a seat map of a layout, a departure, or made up from a seat count. */
export interface SeatMapShape {
  decks: number;
  rows: number;
  columns: number;
  seats: LayoutSeat[];
  body?: VehicleBody | null;
  driver?: LayoutDriver | null;
}

/**
 * What a unit offers its passengers, ticked in the vehicle's page (ADR-279). A fixed short list so
 * every company describes its units the same way and the app can translate it; to add one, add it
 * here and to the three dictionaries (no migration: the column is plain text).
 */
export const VEHICLE_AMENITIES = [
  'air_conditioning',
  'wifi',
  'water',
  'bathroom',
  'usb',
  'screens',
  'blankets',
  'reclining_seats',
  'luggage_hold',
] as const;
export type VehicleAmenity = (typeof VEHICLE_AMENITIES)[number];

export const VEHICLE_AMENITY_LABELS: Record<VehicleAmenity, string> =
  SHARED_MESSAGES.es.vehicleAmenity;

/** Keeps the known amenities of any list, once each and in the canonical order (never throws). */
export function normalizeAmenities(
  values: readonly unknown[] | null | undefined,
): VehicleAmenity[] {
  const wanted = new Set(values ?? []);
  return VEHICLE_AMENITIES.filter((amenity) => wanted.has(amenity));
}

/**
 * What a service promises that a unit does not have (ADR-284), in the canonical order. Empty when
 * the unit has everything or the service promised nothing.
 */
export function missingAmenities(
  promised: readonly VehicleAmenity[],
  offered: readonly VehicleAmenity[],
): VehicleAmenity[] {
  const has = new Set(offered);
  return normalizeAmenities(promised).filter((amenity) => !has.has(amenity));
}

export const SEAT_LAYOUT_PRESETS = [
  'car_4',
  'suv_6',
  'van_15',
  'coach_2_2',
  'sleeper_2_1',
  'double_decker',
] as const;
export type SeatLayoutPreset = (typeof SEAT_LAYOUT_PRESETS)[number];

export const SEAT_LAYOUT_PRESET_LABELS: Record<SeatLayoutPreset, string> = {
  car_4: 'Carro (4 pasajeros + conductor)',
  suv_6: 'Camioneta (6 pasajeros + conductor)',
  van_15: 'Van / minibús (15 pasajeros + conductor)',
  coach_2_2: 'Autobús 2-2 (44 puestos)',
  sleeper_2_1: 'Buscama 2-1 (30 puestos)',
  double_decker: 'Dos pisos (60 puestos)',
};

/** The shape each preset draws, so the vehicle page can offer the ones that fit a unit. */
export const SEAT_LAYOUT_PRESET_BODIES: Record<SeatLayoutPreset, VehicleBody> = {
  car_4: 'car',
  suv_6: 'suv',
  van_15: 'van',
  coach_2_2: 'bus',
  sleeper_2_1: 'bus',
  double_decker: 'bus',
};

/** Seats on the given columns of every row of one deck, numbered from `first`. */
function grid(deck: number, rows: number, seatColumns: number[], first: number): LayoutSeat[] {
  const seats: LayoutSeat[] = [];
  for (let row = 0; row < rows; row++) {
    for (const column of seatColumns) {
      seats.push({ number: String(first + seats.length), deck, row, column });
    }
  }
  return seats;
}

/** The shape that fits a number of passenger seats: up to 4 a car, 6 an SUV, 19 a van, then a coach. */
export function bodyForCapacity(capacity: number): VehicleBody {
  if (capacity <= 4) return 'car';
  if (capacity <= 6) return 'suv';
  if (capacity <= 19) return 'van';
  return 'bus';
}

/**
 * A seat map made up from a number of passenger seats, drawn as the vehicle it would be (a car's
 * driver and one passenger in front and a bench behind, a van's rows of 2+1 with a bench at the
 * back, a coach's 2+2). Used when a departure has only a count, and as the base of the presets.
 */
export function seatMapForCapacity(capacity: number, body?: VehicleBody): SeatMapShape {
  const total = Math.max(1, Math.floor(capacity));
  const shape = body ?? bodyForCapacity(total);
  const seats: LayoutSeat[] = [];
  const put = (row: number, column: number) => {
    if (seats.length < total)
      seats.push({ number: String(seats.length + 1), deck: 0, row, column });
  };
  const left = () => total - seats.length;
  if (shape === 'car' || shape === 'suv') {
    // Front: the driver (not sold) on the left, one passenger on the right. Then benches of 3.
    put(0, 2);
    let row = 1;
    while (left() > 0) {
      for (const column of left() === 2 ? [0, 2] : [0, 1, 2].slice(0, left())) put(row, column);
      row++;
    }
    return {
      decks: 1,
      rows: Math.max(...seats.map((s) => s.row)) + 1,
      columns: 3,
      seats,
      body: shape,
      driver: { row: 0, column: 0 },
    };
  }
  if (shape === 'van') {
    // Front: the driver and two passengers; then rows of 2 + 1 around the aisle, and a bench of 4.
    put(0, 1);
    put(0, 2);
    let row = 1;
    while (left() > 0) {
      for (const column of left() === 4 ? [0, 1, 2, 3] : [0, 1, 3].slice(0, left()))
        put(row, column);
      row++;
    }
    return {
      decks: 1,
      rows: Math.max(...seats.map((s) => s.row)) + 1,
      columns: 4,
      seats,
      body: 'van',
      driver: { row: 0, column: 0 },
    };
  }
  let row = 0;
  while (left() > 0) {
    for (const column of [0, 1, 3, 4].slice(0, left())) put(row, column);
    row++;
  }
  return {
    decks: 1,
    rows: Math.max(...seats.map((s) => s.row)) + 1,
    columns: 5,
    seats,
    body: 'bus',
    driver: null,
  };
}

/** A starting layout the operator can then edit. */
export function presetLayout(preset: SeatLayoutPreset): SeatLayoutInput {
  switch (preset) {
    case 'car_4':
      return { name: 'Carro por puesto', ...seatMapForCapacity(4, 'car') };
    case 'suv_6':
      return { name: 'Camioneta', ...seatMapForCapacity(6, 'suv') };
    case 'van_15':
      return { name: 'Van de 15 puestos', ...seatMapForCapacity(15, 'van') };
    case 'coach_2_2':
      return {
        name: 'Autobús 2-2',
        decks: 1,
        rows: 11,
        columns: 5,
        seats: grid(0, 11, [0, 1, 3, 4], 1),
        body: 'bus',
        driver: null,
      };
    case 'sleeper_2_1':
      return {
        name: 'Buscama 2-1',
        decks: 1,
        rows: 10,
        columns: 4,
        seats: grid(0, 10, [0, 2, 3], 1),
        body: 'bus',
        driver: null,
      };
    case 'double_decker': {
      const lower = grid(0, 4, [0, 2, 3], 1);
      return {
        name: 'Dos pisos',
        decks: 2,
        rows: 12,
        columns: 5,
        seats: [...lower, ...grid(1, 12, [0, 1, 3, 4], lower.length + 1)],
        body: 'bus',
        driver: null,
      };
    }
  }
}

/** The shape to draw: the map's own, or a guess from its size for maps made before shapes existed. */
export function effectiveBody(map: Pick<SeatMapShape, 'body' | 'seats'>): VehicleBody {
  return map.body ?? bodyForCapacity(map.seats.length);
}

/**
 * The driver's cell, shown as a steering wheel: the one the map names, or for a car, SUV or van
 * the corner cell of the front row when nobody sits there (how the first car maps were made).
 */
export function effectiveDriver(
  map: Pick<SeatMapShape, 'body' | 'driver' | 'seats'>,
): LayoutDriver | null {
  if (map.driver !== undefined && map.driver !== null) return map.driver;
  if (map.driver === null && map.body) return null;
  if (effectiveBody(map) === 'bus') return null;
  const taken = map.seats.some((seat) => seat.deck === 0 && seat.row === 0 && seat.column === 0);
  return taken ? null : { row: 0, column: 0 };
}

const SEAT_NUMBER = /^[A-Za-z0-9]{1,4}$/;

/** Returns a Spanish explanation of the first problem, or null when the layout is valid. */
export function layoutProblem(layout: Omit<SeatLayoutInput, 'name'>): string | null {
  const { decks, rows, columns, seats } = layout;
  const limits = SEAT_LAYOUT_LIMITS;
  if (!Number.isInteger(decks) || decks < 1 || decks > limits.maxDecks)
    return 'Usa uno o dos pisos.';
  if (!Number.isInteger(rows) || rows < 1 || rows > limits.maxRows)
    return `Usa entre 1 y ${limits.maxRows} filas.`;
  if (!Number.isInteger(columns) || columns < limits.minColumns || columns > limits.maxColumns)
    return `Usa entre ${limits.minColumns} y ${limits.maxColumns} columnas.`;
  if (layout.body != null && !(VEHICLE_BODIES as readonly string[]).includes(layout.body))
    return 'Elige una forma de vehículo válida.';
  if (seats.length < 1) return 'Agrega al menos un puesto.';
  if (seats.length > limits.maxSeats)
    return `Un vehículo puede tener hasta ${limits.maxSeats} puestos.`;
  const positions = new Set<string>();
  const numbers = new Set<string>();
  for (const seat of seats) {
    if (
      !Number.isInteger(seat.deck) ||
      !Number.isInteger(seat.row) ||
      !Number.isInteger(seat.column) ||
      seat.deck < 0 ||
      seat.deck >= decks ||
      seat.row < 0 ||
      seat.row >= rows ||
      seat.column < 0 ||
      seat.column >= columns
    ) {
      return `El puesto ${seat.number} está fuera del plano.`;
    }
    if (!SEAT_NUMBER.test(seat.number))
      return 'Los números de puesto usan de 1 a 4 letras o cifras.';
    const position = `${seat.deck}:${seat.row}:${seat.column}`;
    if (positions.has(position)) return 'Hay dos puestos en la misma casilla.';
    if (numbers.has(seat.number.toUpperCase())) return `El número ${seat.number} está repetido.`;
    positions.add(position);
    numbers.add(seat.number.toUpperCase());
  }
  const { driver } = layout;
  if (driver) {
    if (
      !Number.isInteger(driver.row) ||
      !Number.isInteger(driver.column) ||
      driver.row < 0 ||
      driver.row >= rows ||
      driver.column < 0 ||
      driver.column >= columns
    )
      return 'El puesto del conductor está fuera del plano.';
    if (positions.has(`0:${driver.row}:${driver.column}`))
      return 'El conductor no puede ir en un asiento de pasajero.';
  }
  return null;
}

/** Renumbers seats 1…n deck by deck, front to back, left to right. */
export function renumberSeats(seats: LayoutSeat[]): LayoutSeat[] {
  return [...seats]
    .sort((a, b) => a.deck - b.deck || a.row - b.row || a.column - b.column)
    .map((seat, index) => ({ ...seat, number: String(index + 1) }));
}

/**
 * Vehicles: the buses and cars an operator runs, assigned to trips by dispatchers. A vehicle can
 * name the seat layout it has, so it is only assigned to departures sold on that map.
 */
export interface FleetVehicle {
  id: string;
  organizationId: string;
  /** Normalized: upper case, letters and digits only, e.g. `A12BC3D`. */
  plate: string;
  /** Free text for staff, e.g. "Unidad 12 · Encava 610". */
  label: string | null;
  /** Set when the vehicle is registered; it only runs routes of the same mode. */
  mode: TransportMode;
  seatLayout: { id: string; name: string; capacity: number } | null;
  /** Inactive vehicles keep their past trips but cannot be assigned again. */
  active: boolean;
  /** Can it run today? Only `available` vehicles are assigned to trips (ADR-146). */
  availability: VehicleAvailability;
  /** Since when it has been in that state (null while it was never changed). */
  availabilitySince: string | null;
  /** Why, in the words of the dispatcher (null when none was written). */
  availabilityNote: string | null;
  /** The independent driver who brought it to a line the platform runs (ADR-039); only they drive it. */
  owner: { userId: string; firstName: string | null; lastName: string | null } | null;
  brand: string | null;
  model: string | null;
  color: string | null;
  /** The partner (socio) who owns the unit; splits the line's earnings (ADR-209). */
  partnerName: string | null;
  year: number | null;
  /** Boats only: how many passengers it may carry (ADR-202); null until it is written down. */
  passengerCapacity: number | null;
  /** Boats only: how many life jackets it carries (ADR-202); null until it is written down. */
  lifeJackets: number | null;
  /** What the unit offers passengers: air, Wi-Fi, water… (ADR-279); empty until the company ticks them. */
  amenities: VehicleAmenity[];
  /** Retired from the fleet, kept with its history; only listed under the `archived` filter (ADR-197). */
  archived: boolean;
  /** Registration, insurance and transport permit, each with its expiry. */
  documents: VehicleDocument[];
  /** The worst state among its documents (`expired` beats `expiring`); null when all are valid. */
  documentAlert: VehicleDocumentStatus | null;
  createdAt: string;
}

/**
 * Operational state of a vehicle (ADR-146), apart from `active` (kept or retired from the fleet):
 * a vehicle in `breakdown` or `maintenance` stays in the fleet but is not assigned to trips until a
 * dispatcher marks it `available` again.
 */
export const VEHICLE_AVAILABILITIES = ['available', 'breakdown', 'maintenance'] as const;
export type VehicleAvailability = (typeof VEHICLE_AVAILABILITIES)[number];

export const VEHICLE_AVAILABILITY_LABELS: Record<VehicleAvailability, string> = {
  available: 'Disponible',
  breakdown: 'Averiado',
  maintenance: 'En mantenimiento',
};

/** `PUT /organizations/:id/vehicles/:vehicleId/availability` (`operations.dispatch`). */
export interface SetVehicleAvailabilityRequest {
  availability: VehicleAvailability;
  /** Up to 300 characters; asked for when the vehicle stops running, optional otherwise. */
  note?: string | null;
}

/** One change of state of a vehicle, newest first in `GET .../vehicles/:vehicleId/availability`. */
export interface VehicleAvailabilityEntry {
  id: string;
  availability: VehicleAvailability;
  note: string | null;
  /** Who changed it (null once that account was deleted). */
  by: { firstName: string | null; lastName: string | null } | null;
  at: string;
  /** Days spent in this state (until the next change, or until today for the current one). */
  days: number;
}

/** Papers a vehicle must carry. The two `boat_*` kinds are the ones a boat needs (ADR-202). */
export const VEHICLE_DOCUMENT_KINDS = [
  'registration',
  'insurance',
  'transport_permit',
  'boat_registration',
  'boat_navigability',
] as const;
export type VehicleDocumentKind = (typeof VEHICLE_DOCUMENT_KINDS)[number];

export const VEHICLE_DOCUMENT_LABELS: Record<VehicleDocumentKind, string> = {
  registration: 'Certificado de circulación',
  insurance: 'Póliza de seguro (RCV)',
  transport_permit: 'Permiso de transporte',
  boat_registration: 'Matrícula de la embarcación',
  boat_navigability: 'Certificado de navegabilidad',
};

/** The papers a boat must have valid on the day of the trip, instead of the RCV policy. */
export const BOAT_REQUIRED_DOCUMENT_KINDS = ['boat_registration', 'boat_navigability'] as const;

/** The papers worth showing for a vehicle: a boat has its own, road vehicles keep the usual three. */
export function documentKindsFor(mode: TransportMode): readonly VehicleDocumentKind[] {
  return mode === 'boat'
    ? ['boat_registration', 'boat_navigability', 'transport_permit']
    : ['registration', 'insurance', 'transport_permit'];
}

/** Most passengers one boat can be registered for (a sanity bound, not a legal figure). */
export const BOAT_MAX_PASSENGERS = 200;

/** `expiring`: within `VEHICLE_DOCUMENT_WARNING_DAYS` days. */
export type VehicleDocumentStatus = 'valid' | 'expiring' | 'expired';
export const VEHICLE_DOCUMENT_WARNING_DAYS = 30;

export interface VehicleDocument {
  kind: VehicleDocumentKind;
  number: string;
  /** Last valid day, `YYYY-MM-DD`. */
  expiresOn: string;
  status: VehicleDocumentStatus;
  /** The operator uploaded the scan or photo of the paper (ADR-161). */
  hasFile: boolean;
}

/** `PUT /organizations/:id/vehicles/:vehicleId/documents/:kind` */
export interface VehicleDocumentInput {
  number: string;
  expiresOn: string;
}

/** Status of a document that expires on `expiresOn` (last valid day) as of `today`. */
export function vehicleDocumentStatus(expiresOn: string, today: string): VehicleDocumentStatus {
  if (expiresOn < today) return 'expired';
  const days =
    (Date.parse(`${expiresOn}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000;
  return days <= VEHICLE_DOCUMENT_WARNING_DAYS ? 'expiring' : 'valid';
}

/** The worst status of a list, or null when every document is valid (or there are none). */
export function worstDocumentStatus(
  statuses: readonly VehicleDocumentStatus[],
): VehicleDocumentStatus | null {
  if (statuses.includes('expired')) return 'expired';
  return statuses.includes('expiring') ? 'expiring' : null;
}

/** Filters of `GET /organizations/:id/vehicles?filter=` (ADR-195). */
export const VEHICLE_FILTERS = [
  'available',
  'unavailable',
  'inactive',
  'documents',
  'no_policy',
  'archived',
] as const;
export type VehicleFilter = (typeof VEHICLE_FILTERS)[number];

export const VEHICLE_FILTER_LABELS: Record<VehicleFilter, string> = {
  available: 'Disponibles',
  unavailable: 'Averiados o en mantenimiento',
  inactive: 'Inactivos',
  documents: 'Con documentos vencidos o por vencer',
  no_policy: 'Sin póliza RCV',
  archived: 'Archivados',
};

/** `GET /organizations/:id/vehicles?q=&filter=`: both optional; `q` matches plate, name or owner. */
export interface VehicleListQuery {
  q?: string;
  filter?: VehicleFilter;
}

/** `GET /organizations/:id/vehicles/summary`: the counters on top of the fleet page. */
export interface FleetSummary {
  /** Vehicles in the fleet, archived ones not included. */
  total: number;
  /** Active and ready to be assigned to trips. */
  available: number;
  breakdown: number;
  maintenance: number;
  inactive: number;
  /** Archived vehicles; they are not counted in the other figures. */
  archived: number;
  /** Active vehicles with at least one expired document. */
  documentsExpired: number;
  /** Active vehicles with a document that expires within `VEHICLE_DOCUMENT_WARNING_DAYS` days. */
  documentsExpiring: number;
  /** Taxi and moto lines: active vehicles without a valid RCV policy (they take no rides). */
  withoutPolicy: number;
}

/** `POST /organizations/:id/vehicles` and `PATCH …/:vehicleId` (all optional on PATCH). */
export interface VehicleInput {
  plate: string;
  /** Only on creation; defaults to the organization's first mode (`modesFor`). */
  mode?: TransportMode;
  label?: string | null;
  seatLayoutId?: string | null;
  active?: boolean;
  brand?: string | null;
  model?: string | null;
  color?: string | null;
  partnerName?: string | null;
  year?: number | null;
  /** Boats only (ADR-202): passengers it may carry and life jackets on board; 1 to `BOAT_MAX_PASSENGERS`. */
  passengerCapacity?: number | null;
  lifeJackets?: number | null;
  /** The amenities ticked for the unit; the list replaces the previous one (omit to keep it). */
  amenities?: VehicleAmenity[];
  /** Only on PATCH: archiving also makes it inactive; un-archiving leaves it inactive. */
  archived?: boolean;
}

/** Vehicle year range accepted by the API. */
export const VEHICLE_YEAR_MIN = 1950;

/** One line of `POST /organizations/:id/vehicles/import` (ADR-197). */
export interface VehicleImportRow {
  plate: string;
  label?: string | null;
  brand?: string | null;
  model?: string | null;
  color?: string | null;
  year?: number | null;
}

export const VEHICLE_IMPORT_MAX_ROWS = 200;

export interface VehicleImportRequest {
  rows: VehicleImportRow[];
}

/** `created`, or why a line was left out (`duplicate`: the plate is already registered). */
export interface VehicleImportLine {
  plate: string;
  status: 'created' | 'duplicate' | 'invalid';
  /** Spanish explanation for the lines that were not created. */
  message: string | null;
}

export interface VehicleImportResult {
  created: number;
  lines: VehicleImportLine[];
}

/** One vehicle in `GET /organizations/:id/vehicles/out-of-service?month=YYYY-MM`. */
export interface OutOfServiceVehicle {
  vehicleId: string;
  plate: string;
  label: string | null;
  breakdownDays: number;
  maintenanceDays: number;
  /** Breakdown plus maintenance, in days with one decimal. */
  totalDays: number;
  /** Times it stopped running during the month. */
  stops: number;
}

export interface OutOfServiceReport {
  /** `YYYY-MM`, Venezuelan time. */
  month: string;
  /** Days of the month already elapsed (the whole month once it is over). */
  elapsedDays: number;
  /** Only vehicles that stopped at some point of the month, worst first. */
  vehicles: OutOfServiceVehicle[];
  totalDays: number;
}

/** Upper case without spaces, dashes or dots: `ab-123 cd` → `AB123CD`. */
export function normalizePlate(plate: string): string {
  return plate.toUpperCase().replace(/[\s.-]/g, '');
}

/**
 * Venezuelan plates have 5 to 8 letters and digits; returns a Spanish explanation or null. A boat
 * carries a registration (matrícula) whose format is not the plate's, so it only has to be 3 to 12
 * letters and digits (ADR-203).
 */
export function plateProblem(plate: string, mode?: TransportMode): string | null {
  if (mode === 'boat') {
    return /^[A-Z0-9]{3,12}$/.test(normalizePlate(plate))
      ? null
      : 'La matrícula debe tener de 3 a 12 letras o cifras.';
  }
  return /^[A-Z0-9]{5,8}$/.test(normalizePlate(plate))
    ? null
    : 'La placa debe tener de 5 a 8 letras o cifras.';
}

/** How a vehicle is shown in lists: plate, then the label. */
export function vehicleName(vehicle: Pick<FleetVehicle, 'plate' | 'label'>): string {
  return vehicle.label ? `${vehicle.plate} · ${vehicle.label}` : vehicle.plate;
}
