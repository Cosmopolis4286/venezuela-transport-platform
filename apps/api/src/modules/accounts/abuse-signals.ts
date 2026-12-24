import {
  ABUSE_CASH_NO_SHOWS,
  ABUSE_REJECTED_PAYMENTS,
  holdExpiryLimit,
  type AbuseSignalKind,
  type AccountAbuseSignal,
} from '@vtp/shared-types';

export interface AbuseCount {
  userId: string;
  name: string | null;
  guest: boolean;
  blocked: boolean;
  kind: AbuseSignalKind;
  count: number;
  lastAt: Date;
}

/**
 * Accounts past a threshold, most recent first (ADR-226). Pure: the service counts, this decides.
 * A signal is a reason to look at the account, never a block by itself.
 */
export function abuseSignals(rows: AbuseCount[]): AccountAbuseSignal[] {
  return rows
    .filter((r) => {
      switch (r.kind) {
        case 'hold_churn':
          return r.count >= holdExpiryLimit(r.guest);
        case 'cash_no_show':
          return r.count >= ABUSE_CASH_NO_SHOWS;
        case 'rejected_payments':
          return r.count >= ABUSE_REJECTED_PAYMENTS;
      }
    })
    .sort((a, b) => b.lastAt.getTime() - a.lastAt.getTime())
    .map((r) => ({ ...r, lastAt: r.lastAt.toISOString() }));
}
