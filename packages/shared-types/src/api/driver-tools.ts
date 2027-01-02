import type { Currency, TransportMode } from './network.js';

/**
 * Tools for drivers (ADR-075): their own expenses, what is left after them, and maintenance
 * reminders. All of it is private to the driver who writes it.
 */

export const EXPENSE_KINDS = ['fuel', 'parts', 'maintenance', 'toll', 'food', 'other'] as const;
export type ExpenseKind = (typeof EXPENSE_KINDS)[number];
export const EXPENSE_KIND_LABELS: Record<ExpenseKind, string> = {
  fuel: 'Gasolina',
  parts: 'Repuestos',
  maintenance: 'Mantenimiento',
  toll: 'Peaje',
  food: 'Comida',
  other: 'Otro',
};

export interface DriverExpense {
  id: string;
  kind: ExpenseKind;
  amount: string;
  currency: Currency;
  /** Venezuelan calendar day. */
  spentOn: string;
  note: string | null;
  /** The departure this cost belongs to, when the driver picked one (ADR-199). */
  trip: ExpenseTrip | null;
  /** The driver showed this cost to the organization that runs `trip`; private otherwise. */
  sharedWithOrganization: boolean;
}

/** A departure the driver can attach a cost to: one they drove (or are assigned) recently. */
export interface ExpenseTrip {
  id: string;
  /** "Caracas → Mérida", as the route is named. */
  label: string;
  departsAt: string;
}

/** `POST /me/expenses`. `spentOn` defaults to today (Venezuela). */
export interface CreateExpenseRequest {
  kind: ExpenseKind;
  amount: string;
  currency: Currency;
  spentOn?: string;
  note?: string;
  /** One of the driver's departures (`GET /me/expenses/trips`). */
  tripId?: string;
  /** Needs `tripId`. The organization of that departure sees the cost in its profitability report. */
  shareWithOrganization?: boolean;
}

/** `PUT /me/expenses/:id/sharing`: show or hide an expense from the organization of its trip. */
export interface SetExpenseSharingRequest {
  shared: boolean;
}

/** Days back from today a departure can still be picked for an expense. */
export const EXPENSE_TRIP_WINDOW_DAYS = 14;

/** One departure in `GET /organizations/:id/reports/profitability` (ADR-199). */
export interface TripProfitability {
  tripId: string;
  routeName: string;
  serviceDate: string;
  departsAt: string;
  /** Null when no driver is assigned. */
  driver: { firstName: string | null; lastName: string | null } | null;
  /** Money the departure earned for the organization (ledger, net of commission and refunds). */
  earned: { currency: Currency; amount: string }[];
  /** Costs the driver chose to share; none when the driver shared nothing. */
  sharedCosts: { currency: Currency; amount: string }[];
  /** `earned − sharedCosts` per currency, only for currencies with a shared cost. */
  net: { currency: Currency; amount: string }[];
  /** At least one currency where the shared costs exceed what the departure earned. */
  atLoss: boolean;
}

export interface ProfitabilityReport {
  from: string;
  to: string;
  /** Departures with earnings or shared costs in the range, worst first. */
  trips: TripProfitability[];
  /** Departures of the range that have at least one shared cost. */
  withCosts: number;
}

export const MAX_EXPENSE_NOTE_LENGTH = 120;

/**
 * Rides and sales the driver did on their own, outside the platform (ADR-198): a private ledger so
 * the app is also their own books, whatever the service (taxi, moto, bus) and however they were
 * paid. It never reaches the line, the platform's reports, the driver's level, reputation or
 * financing: those only read what happened through the platform.
 */
export const OWN_RIDE_MODES = ['taxi', 'moto', 'bus', 'other'] as const;
export type OwnRideMode = (typeof OWN_RIDE_MODES)[number];
export const OWN_RIDE_MODE_LABELS: Record<OwnRideMode, string> = {
  taxi: 'Taxi',
  moto: 'Mototaxi',
  bus: 'Autobús',
  other: 'Otro',
};

export const OWN_RIDE_METHODS = [
  'cash',
  'pago_movil',
  'bank_transfer',
  'pix',
  'usdt',
  'other',
] as const;
export type OwnRideMethod = (typeof OWN_RIDE_METHODS)[number];
export const OWN_RIDE_METHOD_LABELS: Record<OwnRideMethod, string> = {
  cash: 'Efectivo',
  pago_movil: 'Pago móvil',
  bank_transfer: 'Transferencia',
  pix: 'PIX',
  usdt: 'USDT',
  other: 'Otro',
};

export const MAX_OWN_RIDE_PASSENGERS = 60;

export interface OwnRide {
  id: string;
  mode: OwnRideMode;
  /** What the driver charged in total, in `currency`. */
  amount: string;
  currency: Currency;
  passengers: number;
  paymentMethod: OwnRideMethod;
  /** Venezuelan calendar day. */
  occurredOn: string;
  note: string | null;
  /** BCV bolívares per dollar of that day (null: none on record). */
  vesPerUsd: string | null;
}

/**
 * `POST /me/own-rides`. `clientId` is chosen by the phone: sent twice (no signal, a lost answer),
 * it is still one ride. `occurredOn` defaults to today.
 */
export interface CreateOwnRideRequest {
  clientId: string;
  mode: OwnRideMode;
  amount: string;
  currency: Currency;
  passengers?: number;
  paymentMethod: OwnRideMethod;
  occurredOn?: string;
  note?: string;
}

/** What one currency left the driver in a period. All amounts have two decimals. */
export interface ProfitFigures {
  currency: Currency;
  /**
   * Earned on rides and trips of the platform (net of refunds): paid through the app, or in cash
   * to the driver on a ride asked for through it (ADR-194).
   */
  appEarned: string;
  /** Cash fares the driver recorded themselves (ADR-033), private to them. */
  cash: string;
  /** Rides and sales done outside the platform, any payment method (ADR-198). */
  own: string;
  expenses: string;
  /** `appEarned + cash + own − expenses`; negative when the period cost more than it earned. */
  net: string;
}

/** What came in and went out on one Venezuelan day, in one currency (for the chart). */
export interface ProfitDay {
  date: string;
  currency: Currency;
  /** Platform earnings, recorded cash and own rides. */
  income: string;
  expenses: string;
}

/** `GET /me/profit?from&to` */
export interface ProfitSummary {
  from: string;
  to: string;
  byCurrency: ProfitFigures[];
  /** Only days with movement, oldest first. */
  byDay: ProfitDay[];
  /** The driver's own rides of the range by payment method, in the currency they charged. */
  ownByMethod: { method: OwnRideMethod; currency: Currency; count: number; amount: string }[];
  ownRides: OwnRide[];
  expensesByKind: { kind: ExpenseKind; currency: Currency; amount: string }[];
  expenses: DriverExpense[];
}

export const MAINTENANCE_KINDS = [
  'oil',
  'tires',
  'brakes',
  'battery',
  'service',
  'other',
  'filters',
  'chain',
  'spark_plug',
  'propeller',
  'hull',
  'safety_gear',
] as const;
export type MaintenanceKind = (typeof MAINTENANCE_KINDS)[number];
export const MAINTENANCE_KIND_LABELS: Record<MaintenanceKind, string> = {
  oil: 'Cambio de aceite',
  tires: 'Cauchos',
  brakes: 'Frenos',
  battery: 'Batería',
  service: 'Revisión general',
  other: 'Otro',
  filters: 'Filtros',
  chain: 'Cadena',
  spark_plug: 'Bujías',
  propeller: 'Hélice y eje',
  hull: 'Casco y pintura',
  safety_gear: 'Chalecos y extintor',
};
/** Suggested intervals; the driver can change them. */
export const MAINTENANCE_DEFAULTS: Record<
  MaintenanceKind,
  { everyDays: number | null; everyKm: number | null }
> = {
  oil: { everyDays: 120, everyKm: 5000 },
  tires: { everyDays: 365, everyKm: 40000 },
  brakes: { everyDays: 180, everyKm: 20000 },
  battery: { everyDays: 730, everyKm: null },
  service: { everyDays: 180, everyKm: 10000 },
  other: { everyDays: null, everyKm: null },
  filters: { everyDays: 365, everyKm: 15000 },
  chain: { everyDays: 90, everyKm: 3000 },
  spark_plug: { everyDays: 365, everyKm: 12000 },
  propeller: { everyDays: 180, everyKm: null },
  hull: { everyDays: 365, everyKm: null },
  safety_gear: { everyDays: 180, everyKm: null },
};

/**
 * Which reminders the app suggests for each kind of vehicle (ADR-399). `other` is not listed: it
 * is always offered last, with a name and intervals of the driver's own. A boat has no odometer,
 * so its reminders count days only.
 */
export const MAINTENANCE_KINDS_BY_MODE: Record<TransportMode, readonly MaintenanceKind[]> = {
  car: ['oil', 'filters', 'tires', 'brakes', 'battery', 'service'],
  bus: ['oil', 'filters', 'tires', 'brakes', 'battery', 'service'],
  motorcycle: ['oil', 'chain', 'spark_plug', 'tires', 'brakes', 'battery', 'service'],
  boat: ['oil', 'propeller', 'hull', 'safety_gear', 'battery', 'service'],
};

/** Whether the vehicle has an odometer the driver can read (boats do not). */
export const MODES_WITH_ODOMETER: readonly TransportMode[] = ['car', 'bus', 'motorcycle'];

/** The interval a reminder of `kind` starts with on a `mode` vehicle: days only on a boat. */
export function suggestedInterval(
  kind: MaintenanceKind,
  mode: TransportMode,
): { everyDays: number | null; everyKm: number | null } {
  const { everyDays, everyKm } = MAINTENANCE_DEFAULTS[kind];
  if (!MODES_WITH_ODOMETER.includes(mode)) return { everyDays: everyDays ?? 180, everyKm: null };
  return { everyDays, everyKm };
}

/** A reminder goes out this many days (or kilometres) before it is due. */
export const MAINTENANCE_NOTICE_DAYS = 7;
export const MAINTENANCE_NOTICE_KM = 300;

export type MaintenanceStatus = 'ok' | 'soon' | 'overdue';

export interface MaintenanceItem {
  id: string;
  kind: MaintenanceKind;
  name: string;
  everyDays: number | null;
  everyKm: number | null;
  lastDoneOn: string;
  lastDoneKm: number | null;
  dueOn: string | null;
  dueKm: number | null;
  status: MaintenanceStatus;
  /** Negative when overdue; null when the item is not counted in days. */
  daysLeft: number | null;
  kmLeft: number | null;
}

export interface MaintenanceOverview {
  /** The last odometer reading the driver typed, or null. */
  odometerKm: number | null;
  items: MaintenanceItem[];
}

/** `POST /me/maintenance`: at least one of `everyDays` and `everyKm`. */
export interface CreateMaintenanceRequest {
  kind: MaintenanceKind;
  /** Required for `other`; otherwise the kind's label. */
  name?: string;
  everyDays?: number;
  everyKm?: number;
  lastDoneOn?: string;
  lastDoneKm?: number;
}

/**
 * `PATCH /me/maintenance/:id`: change how often a reminder comes. A field left out stays; `null`
 * clears that interval. At least one of the two must remain.
 */
export interface UpdateMaintenanceRequest {
  everyDays?: number | null;
  everyKm?: number | null;
}

/** `POST /me/maintenance/:id/done`: done today unless told otherwise. */
export interface MaintenanceDoneRequest {
  doneOn?: string;
  km?: number;
}

/** `PUT /me/odometer` */
export interface SetOdometerRequest {
  km: number;
}

export const MAX_ODOMETER_KM = 2_000_000;

const DAY_MS = 86_400_000;
const dayNumber = (isoDate: string) => Math.floor(Date.parse(`${isoDate}T00:00:00Z`) / DAY_MS);

/** The date `days` after `isoDate`. */
export function addDaysIso(isoDate: string, days: number): string {
  return new Date((dayNumber(isoDate) + days) * DAY_MS).toISOString().slice(0, 10);
}

/**
 * Where an item stands today. It is due on `lastDoneOn + everyDays` and at `lastDoneKm + everyKm`
 * (only when both the interval and the last reading are known); whichever comes first counts. The
 * kilometres left need the driver's latest odometer reading.
 */
export function maintenanceStatus(
  item: Pick<MaintenanceItem, 'everyDays' | 'everyKm' | 'lastDoneOn' | 'lastDoneKm'>,
  today: string,
  odometerKm: number | null,
): Pick<MaintenanceItem, 'dueOn' | 'dueKm' | 'daysLeft' | 'kmLeft' | 'status'> {
  const dueOn = item.everyDays ? addDaysIso(item.lastDoneOn, item.everyDays) : null;
  const dueKm = item.everyKm && item.lastDoneKm !== null ? item.lastDoneKm + item.everyKm : null;
  const daysLeft = dueOn ? dayNumber(dueOn) - dayNumber(today) : null;
  const kmLeft = dueKm !== null && odometerKm !== null ? dueKm - odometerKm : null;
  const overdue = (daysLeft !== null && daysLeft < 0) || (kmLeft !== null && kmLeft < 0);
  const soon =
    (daysLeft !== null && daysLeft <= MAINTENANCE_NOTICE_DAYS) ||
    (kmLeft !== null && kmLeft <= MAINTENANCE_NOTICE_KM);
  return { dueOn, dueKm, daysLeft, kmLeft, status: overdue ? 'overdue' : soon ? 'soon' : 'ok' };
}

/** Fewest departures with shared costs before a fare suggestion is shown (ADR-200). */
export const FARE_SUGGESTION_MIN_TRIPS = 3;
/** Days of departures a fare suggestion looks at. */
export const FARE_SUGGESTION_DAYS = 90;

/** One route's break-even fare in one currency (ADR-200). */
export interface FareSuggestion {
  routeId: string;
  routeName: string;
  distanceKm: string;
  currency: Currency;
  /** Shared cost per kilometer across the company's routes that have kilometers. */
  costPerKm: string;
  /** Average paying passengers per departure of this route. */
  averageSeats: string;
  /** Per passenger, to cover the shared costs of a departure; no margin included. */
  breakEvenFare: string;
  /** The end-to-end fare today, when it is in the same currency. */
  currentFare: string | null;
}

/** `GET /organizations/:id/reports/fare-suggestions` */
export interface FareSuggestionReport {
  days: number;
  /** Departures with shared costs on routes that have kilometers. */
  tripsWithCosts: number;
  /** Routes that cannot be priced yet, and why. */
  missing: { routeId: string; routeName: string; reason: 'no_km' | 'no_sales' }[];
  suggestions: FareSuggestion[];
}
