/**
 * Support requests (ADR-237): a person writes to VTP from the help center, follows the answer in
 * a thread and is told when support replies. Spanish only (support is run in Spanish).
 */
export const SUPPORT_CATEGORIES = [
  'booking',
  'payment',
  'account',
  'organization',
  'app',
  'suggestion',
  'other',
] as const;
export type SupportCategory = (typeof SUPPORT_CATEGORIES)[number];

export const SUPPORT_CATEGORY_LABELS: Record<SupportCategory, string> = {
  booking: 'Una reserva o un viaje',
  payment: 'Un pago o un reembolso',
  account: 'Mi cuenta',
  organization: 'Mi empresa, línea o terminal',
  app: 'Algo no funciona en la app o la web',
  suggestion: 'Una sugerencia',
  other: 'Otra cosa',
};

/**
 * `open`: waiting for support; `answered`: support replied, waiting for the person; `closed`:
 * solved (the person can reopen it by writing again).
 */
export const SUPPORT_TICKET_STATUSES = ['open', 'answered', 'closed'] as const;
export type SupportTicketStatus = (typeof SUPPORT_TICKET_STATUSES)[number];

export const SUPPORT_TICKET_STATUS_LABELS: Record<SupportTicketStatus, string> = {
  open: 'Esperando a soporte',
  answered: 'Te respondieron',
  closed: 'Cerrada',
};

export const SUPPORT_SUBJECT_MAX = 120;
export const SUPPORT_BODY_MAX = 2000;
/** Requests a person may have open (not closed) at once. */
export const SUPPORT_MAX_OPEN_TICKETS = 5;
/** Messages in a row a person may send while support has not answered yet. */
export const SUPPORT_MAX_UNANSWERED_MESSAGES = 3;

/** What to tell the person about when they will hear back: no promises we cannot keep. */
export const SUPPORT_RESPONSE_HINT =
  'Te respondemos en horario de atención. Te avisamos aquí, en la campana y por correo.';

export interface CreateSupportTicketRequest {
  category: SupportCategory;
  subject: string;
  body: string;
  /** The code of one of the person's own bookings (`VTP-7K3QXA`), when it is about one. */
  bookingCode?: string;
  /**
   * For a request about the person's company (`organization` category): which one, among those
   * they belong to. Left out, it is the only one they belong to, if there is only one.
   */
  organizationId?: string;
}

export interface ReplySupportTicketRequest {
  body: string;
}

export interface RateSupportTicketRequest {
  /** 1 to 5. */
  stars: number;
  comment?: string;
}

export interface SupportMessage {
  id: string;
  /** From the support team (never names the person who wrote it) or from the requester. */
  fromStaff: boolean;
  body: string;
  createdAt: string;
}

export interface SupportTicketSummary {
  id: string;
  /** Short code to quote, e.g. `SOP-4K7Q2M`. */
  code: string;
  category: SupportCategory;
  subject: string;
  status: SupportTicketStatus;
  createdAt: string;
  updatedAt: string;
  /** Support wrote after the last time the person opened it. */
  unread: boolean;
}

/** `GET /me/support/tickets/:id`. */
export interface SupportTicketDetail extends SupportTicketSummary {
  bookingCode: string | null;
  messages: SupportMessage[];
  /** The person's rating of the help they got; only once closed. */
  rating: { stars: number; comment: string | null } | null;
}

/** The last days the support figures cover (`GET /admin/support/tickets/metrics`). */
export const SUPPORT_METRICS_DAYS = 30;

/** How well support is answering (ADR-346); what people asked in the last `days` days. */
export interface AdminSupportMetrics {
  days: number;
  /** Requests opened in the range. */
  opened: number;
  /** Of those, how many already have a first answer. */
  answered: number;
  /** Time from opening to the first answer; null while none was answered. */
  firstResponse: {
    medianMinutes: number;
    /** Share of the answered ones that got their first answer within 24 hours (0-100). */
    within24hPercent: number;
  } | null;
  /** Ratings left on requests closed in the range; null while there is none. */
  rating: { average: number; count: number } | null;
  /** Requests waiting for support now (any date), by how long they have waited. */
  waiting: { total: number; over24h: number; over72h: number; oldestAt: string | null };
  /** Requests opened in the range, by topic, the most asked first. */
  byCategory: { category: SupportCategory; opened: number }[];
}

/** An inbox row for the support team (`GET /admin/support/tickets`). */
/** `GET /admin/support/tickets/counts`: how many tickets are in each state (the tabs of the inbox). */
export type AdminSupportCounts = Record<SupportTicketStatus, number>;

export interface AdminSupportTicketSummary extends SupportTicketSummary {
  requester: { id: string; name: string };
  /** The company the request is about (`organization` category), when known. */
  organization: { id: string; name: string } | null;
  /** Messages in the thread. */
  messageCount: number;
}

/** `GET /admin/support/tickets/:id`: the thread with who is asking, to help them. */
export interface AdminSupportTicketDetail extends Omit<SupportTicketDetail, 'unread'> {
  requester: { id: string; name: string; email: string | null; phone: string | null };
  bookingId: string | null;
  organization: { id: string; name: string } | null;
  /** Which app the person writes from, to reach them in the right one. */
  app: 'passenger' | 'transport';
}

/** The web page of a ticket for the person who owns it. */
export const supportTicketPath = (id: string) => `/portal/help/requests/${id}`;
