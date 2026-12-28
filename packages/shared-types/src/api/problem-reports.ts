/**
 * "Reportar un problema" en un viaje de autobús o carro por puesto (ADR-059): el pasajero dice que
 * cobraron de más, que no completaron la ruta o que la salida no ocurrió. La empresa lo ve en su
 * portal y lo cierra con una respuesta; la plataforma ve cuántos tiene cada empresa.
 */

export const PROBLEM_KINDS = [
  'overcharged',
  'incomplete_route',
  'did_not_leave',
  'unsafe_driving',
  'other',
] as const;
export type ProblemKind = (typeof PROBLEM_KINDS)[number];

export const PROBLEM_KIND_LABELS: Record<ProblemKind, string> = {
  overcharged: 'Me cobraron de más',
  incomplete_route: 'No completaron la ruta',
  did_not_leave: 'La salida no ocurrió',
  unsafe_driving: 'Manejo peligroso',
  other: 'Otro problema',
};

export const PROBLEM_STATUSES = ['open', 'resolved'] as const;
export type ProblemStatus = (typeof PROBLEM_STATUSES)[number];

/** Longest comment a passenger or a company writes. */
export const PROBLEM_TEXT_MAX = 500;
/** A passenger can report from the departure until this many days after the trip ends. */
export const PROBLEM_WINDOW_DAYS = 7;

/** Platform support can remind the company of an unanswered report once per this many hours. */
export const PROBLEM_REMINDER_GAP_HOURS = 24;

/** A passenger can write back to the company's answer this many times per report. */
export const PROBLEM_MAX_FOLLOWUPS = 3;
/** ...within this many days of the company's answer. */
export const PROBLEM_FOLLOWUP_DAYS = 7;

/** One message of a report's thread: the passenger's follow-ups and the company's answers. */
export interface ProblemReportMessage {
  fromCompany: boolean;
  body: string;
  createdAt: string;
}

/** `POST /me/bookings/:bookingId/problem-report/messages`: write back after the company answered. */
export interface CreateProblemFollowUpRequest {
  body: string;
}

/** `POST /me/bookings/:bookingId/problem-report` */
export interface CreateProblemReportRequest {
  kind: ProblemKind;
  comment?: string;
}

/** What the passenger sees of their report (`GET /me/bookings/:bookingId/problem-report`). */
export interface MyProblemReport {
  id: string;
  kind: ProblemKind;
  status: ProblemStatus;
  /** The company's answer once it closed the report. */
  resolution: string | null;
  createdAt: string;
  resolvedAt: string | null;
  /** Passenger-safe status changes, oldest first. */
  history?: ProblemReportHistoryEntry[];
  /** The company's answers and the passenger's replies, oldest first (ADR-345). */
  messages: ProblemReportMessage[];
  /** The passenger can still write back: answered, within the days and the replies allowed. */
  canFollowUp: boolean;
}

export interface RouteDeviationSummary {
  episodes: number;
  /** Greatest distance from the route line across recorded episodes. */
  maxMeters: number;
  latest: {
    startedAt: string;
    lastSeenAt: string;
    endedAt: string | null;
  } | null;
}

/** A report for the company: `GET /organizations/:id/problem-reports?status=open|resolved`. */
export interface ProblemReportHistoryEntry {
  action: 'created' | 'resolved' | 'reopened';
  /** Display name only; never expose contact details in the audit timeline. */
  actorName: string | null;
  occurredAt: string;
  previousStatus: ProblemStatus | null;
  newStatus: ProblemStatus;
  /** The company's response, when the action closed the report. */
  details: string | null;
}

export interface ProblemReport extends MyProblemReport {
  /** Append-only actions recorded for this report, oldest first. */
  history: ProblemReportHistoryEntry[];
  bookingCode: string;
  route: { id: string; name: string };
  serviceDate: string;
  comment: string | null;
  /** Who drove the trip, if the company had assigned a driver. */
  driverName: string | null;
  /** GPS deviation summary, without precise coordinates. */
  routeDeviation: RouteDeviationSummary | null;
  /** How to reach the passenger: the phone they left when booking. */
  contactPhone: string | null;
}

/** `POST /organizations/:id/problem-reports/:reportId/resolve` */
export interface ResolveProblemReportRequest {
  /** What the company did or answers; shown to the passenger. */
  resolution: string;
}

/** Reports per company, for the platform's metrics (`PlatformMetrics.problemReports`). */
export interface ProblemReportMetrics {
  /** Opened in the range. */
  opened: number;
  /** Waiting for an answer now, whatever their date. */
  open: number;
  /** Companies with the most reports opened in the range (up to 10). */
  byOrganization: { organization: { id: string; name: string }; opened: number; open: number }[];
}

/** Platform support view: organization context, without exposing the passenger's phone number. */
export interface PlatformProblemReport extends Omit<ProblemReport, 'contactPhone'> {
  /** Operational assignment captured from the trip; null when no vehicle was assigned. */
  vehicle: { id: string; plate: string; label: string | null } | null;
  /** Stable trip reference for cross-checking dispatch and audit records. */
  tripId: string;
  /** Operational events recorded by the assigned driver or dispatcher. */
  tripStatus: {
    status: 'scheduled' | 'cancelled';
    departedAt: string | null;
    arrivedAt: string | null;
    cancellationReason: string | null;
    delayMinutes: number | null;
    delayReason: string | null;
    delayedAt: string | null;
  };
  organization: { id: string; name: string };
}
