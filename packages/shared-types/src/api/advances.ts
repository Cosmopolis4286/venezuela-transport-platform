/**
 * Advances with a discount for independent drivers (ADR-311). A driver on a level marked for
 * financing asks for an advance up to the level's limit; finance approves it by hand, transfers it
 * and records the reference. It is repaid by a share of each weekly payout and, if that is not
 * enough, by a payment the driver reports and finance confirms. Everything is behind the
 * `financingEnabled` switch of the levels (ADR-075), off by default.
 */
import type { PayoutMethod } from './settlements.js';

/** Largest limit one level can set, in dollars. */
export const MAX_ADVANCE_LIMIT = 10_000;
export const ADVANCE_NOTE_MAX = 200;
/** Share of each weekly payout that can be kept for the advance: default and ceiling. */
export const DEFAULT_ADVANCE_WEEKLY_PERCENT = 50;
export const MAX_ADVANCE_WEEKLY_PERCENT = 100;

export const ADVANCE_STATUSES = [
  'requested',
  'approved',
  'sent',
  'repaid',
  'rejected',
  'cancelled',
] as const;
export type AdvanceStatus = (typeof ADVANCE_STATUSES)[number];

/** Statuses that count as the driver's one open advance. */
export const OPEN_ADVANCE_STATUSES: readonly AdvanceStatus[] = ['requested', 'approved', 'sent'];

export const ADVANCE_STATUS_LABELS: Record<AdvanceStatus, string> = {
  requested: 'Por revisar',
  approved: 'Aprobado: por transferir',
  sent: 'Entregado: por devolver',
  repaid: 'Devuelto',
  rejected: 'Rechazado',
  cancelled: 'Cancelado',
};

/** A payment of the advance the driver reported, waiting for finance (or decided). */
export interface AdvancePaymentReport {
  id: string;
  amount: string;
  method: PayoutMethod;
  /** The transfer's operation number. */
  reference: string;
  status: 'reported' | 'confirmed' | 'rejected';
  rejectionReason: string | null;
  createdAt: string;
}

export interface DriverAdvance {
  id: string;
  /** Dollars. */
  amount: string;
  repaid: string;
  /** What is still owed: `amount - repaid`. */
  outstanding: string;
  status: AdvanceStatus;
  note: string | null;
  rejectionReason: string | null;
  levelName: string;
  createdAt: string;
  sentAt: string | null;
  repaidAt: string | null;
  /** The last payment the driver reported, while it waits or when rejected. */
  report: AdvancePaymentReport | null;
}

/** Why the driver cannot ask for an advance now. */
export type AdvanceBlock =
  'no_level' | 'level_without_advance' | 'held' | 'open_advance' | 'no_payout_account';

/** `GET /api/v1/me/advances`: only for independent drivers while financing is on. */
export interface MyAdvances {
  /** Most the driver can ask for now (their level's limit), dollars. */
  limit: string;
  blocked: AdvanceBlock | null;
  /** Share of each weekly payout kept for the advance. */
  weeklyPercent: number;
  /** The open advance, if any, and the closed ones, newest first. */
  open: DriverAdvance | null;
  history: DriverAdvance[];
  /** Where to send the payment of an advance: the platform's active USDT account fields. */
  accounts: { method: PayoutMethod; fields: Record<string, string> }[];
}

/** `POST /api/v1/me/advances` */
export interface RequestAdvanceRequest {
  amount: string;
  note?: string;
}

/** `POST /api/v1/me/advances/:id/payments` */
export interface ReportAdvancePaymentRequest {
  amount: string;
  method: PayoutMethod;
  reference: string;
}

/** A row of the finance queue. */
export interface AdminAdvance extends DriverAdvance {
  driver: { id: string; name: string; phone: string | null };
  line: string;
  /** Where to transfer it, as the driver registered it. */
  account: {
    method: PayoutMethod;
    bank: string;
    account: string;
    holderId: string;
    holderName: string;
  } | null;
}

/** `GET /api/v1/admin/advances` */
export interface AdminAdvances {
  /** Requests to review, approved ones to transfer, payments to confirm, and what is owed. */
  requested: AdminAdvance[];
  approved: AdminAdvance[];
  /** Entregados con saldo pendiente (with or without a payment waiting). */
  outstanding: AdminAdvance[];
  recent: AdminAdvance[];
  totals: { outstanding: string; sentThisMonth: string; repaidThisMonth: string };
}

/** `POST /api/v1/admin/advances/:id/sent` */
export interface MarkAdvanceSentRequest {
  method: PayoutMethod;
  reference: string;
}

/** `POST /api/v1/admin/advances/:id/reject` and `.../payments/:reportId/reject` */
export interface RejectAdvanceRequest {
  reason: string;
}
