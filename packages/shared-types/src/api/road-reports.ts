/**
 * Estado real de las vías (ADR-128): cualquier persona con cuenta reporta un problema del camino
 * (carretera mala, puente cerrado, falta de combustible…). Otros confirman o dicen que ya pasó, y
 * el personal de moderación lo verifica o lo descarta. Un reporte sin verificar NUNCA suspende una
 * ruta ni un viaje: solo se muestra marcado como «sin verificar». Vence solo, a las pocas horas.
 */

export const ROAD_REPORT_CATEGORIES = [
  'bad_road',
  'blocked_road',
  'bridge_damaged',
  'vehicle_broken',
  'no_fuel',
  'delay',
  'service_suspended',
  'irregular_fare',
  'incomplete_route',
  'security',
  'accessibility',
  // River transport (ADR-203)
  'water_low',
  'water_rough',
  'river_debris',
  'dock_closed',
] as const;
export type RoadReportCategory = (typeof ROAD_REPORT_CATEGORIES)[number];

export const ROAD_REPORT_CATEGORY_LABELS: Record<RoadReportCategory, string> = {
  bad_road: 'Carretera deteriorada',
  blocked_road: 'Carretera intransitable',
  bridge_damaged: 'Puente dañado o cerrado',
  vehicle_broken: 'Unidad averiada',
  no_fuel: 'Falta de combustible',
  delay: 'Retrasos',
  service_suspended: 'Salidas suspendidas',
  irregular_fare: 'Tarifa irregular',
  incomplete_route: 'Recorrido incompleto',
  security: 'Problema de seguridad',
  accessibility: 'Problema de accesibilidad',
  water_low: 'Río: poca agua',
  water_rough: 'Río: oleaje fuerte',
  river_debris: 'Río: troncos o escombros',
  dock_closed: 'Embarcadero cerrado',
};

/** `pending` waits for moderation; the others are the moderator's decision. Expiry is derived. */
export const ROAD_REPORT_STATUSES = ['pending', 'verified', 'resolved', 'rejected'] as const;
export type RoadReportStatus = (typeof ROAD_REPORT_STATUSES)[number];

/** What a person sees: the stored status, or `expired` once its time ran out. */
export type RoadReportShownStatus = RoadReportStatus | 'expired';

export const ROAD_REPORT_STATUS_LABELS: Record<RoadReportShownStatus, string> = {
  pending: 'Sin verificar',
  verified: 'Verificado',
  resolved: 'Resuelto',
  rejected: 'Descartado',
  expired: 'Vencido',
};

export const ROAD_REPORT_CONFIRMATION_KINDS = ['still_there', 'cleared'] as const;
export type RoadReportConfirmationKind = (typeof ROAD_REPORT_CONFIRMATION_KINDS)[number];

export const ROAD_REPORT_PLACE_MAX = 120;
export const ROAD_REPORT_NOTE_MAX = 300;
/** How many reports one person can send per day (anti-spam). */
export const ROAD_REPORT_DAILY_LIMIT = 5;
/**
 * A passenger can report only on a route of a confirmed booking whose trip already left and left
 * at most this many hours ago (so: travelling now, or travelled recently). Anti-spam (ADR-187).
 */
export const ROAD_REPORT_TRIP_WINDOW_HOURS = 48;
/** Passengers without staff or active-company membership have a lower daily limit. */
export const ROAD_REPORT_PASSENGER_DAILY_LIMIT = 3;
/** Allegations stay private until moderation verifies them. */
export const ROAD_REPORT_SENSITIVE_CATEGORIES: readonly RoadReportCategory[] = [
  'irregular_fare',
  'incomplete_route',
  'security',
];
/** A report stays visible this long; a moderator verifying it restarts the clock. */
export const ROAD_REPORT_LIFETIME_HOURS = 48;
/** This many «ya pasó» votes put a report at the top of the moderation queue. */
export const ROAD_REPORT_CLEARED_FLAG = 3;

export interface CreateRoadReportRequest {
  category: RoadReportCategory;
  /** Where it is, in words ("Puente sobre el río Caroní, vía Upata"). */
  place: string;
  /** What is happening, in a few words. */
  note?: string;
  /** The route it affects, when the person knows it. */
  routeId?: string;
  /** From the phone's GPS, when the app has it. */
  latitude?: number;
  longitude?: number;
}

export interface ConfirmRoadReportRequest {
  kind: RoadReportConfirmationKind;
}

export interface RoadReport {
  id: string;
  category: RoadReportCategory;
  place: string;
  note: string | null;
  status: RoadReportShownStatus;
  routeId: string | null;
  routeName: string | null;
  latitude: number | null;
  longitude: number | null;
  /** The reporter attached a photo; it is shown to the reporter and moderators, and to all once verified. */
  hasEvidence: boolean;
  createdAt: string;
  expiresAt: string;
  /** People who said it is still there (the reporter counts once). */
  stillThere: number;
  /** People who said it already passed. */
  cleared: number;
  /** What the signed-in person already said about it, if anything. */
  myConfirmation: RoadReportConfirmationKind | null;
  mine: boolean;
}

/** A report in the moderation queue. */
export interface AdminRoadReport extends RoadReport {
  reporterName: string;
  moderationNote: string | null;
  /** `cleared` reached `ROAD_REPORT_CLEARED_FLAG`: probably over, check it first. */
  flaggedCleared: boolean;
}

export interface ModerateRoadReportRequest {
  note?: string;
}

/** `GET /me/road-reports/routes`: where this person may report (ADR-187). */
export interface RoadReportRoutes {
  /** Platform staff and active-company members can report on any route (or none). */
  anyRoute: boolean;
  /** Passengers: the routes of their trips under way or finished within the window. */
  routes: { id: string; name: string }[];
}
