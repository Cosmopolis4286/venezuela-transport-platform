import {
  REVIEW_EXPIRY_WARNING_DAYS,
  type DocumentKind,
  type ReviewSignal,
} from '@vtp/shared-types';

export interface SignalInput {
  documents: { kind: DocumentKind; sha256: string; expiresOn: string | null }[];
  /** Kinds of this application's documents whose exact file also sits in another application. */
  kindsSeenElsewhere: DocumentKind[];
  rejectedBefore: number;
  contactVerified: boolean;
  /** `YYYY-MM-DD` in Venezuelan time. */
  today: string;
}

/**
 * What the platform noticed about an application, for the reviewer (ADR-220). These are hints to
 * look closer, never a verdict: a person still accepts or rejects each document.
 */
export function reviewSignals(input: SignalInput): ReviewSignal[] {
  const signals: ReviewSignal[] = [];

  const byFile = new Map<string, DocumentKind[]>();
  for (const d of input.documents) byFile.set(d.sha256, [...(byFile.get(d.sha256) ?? []), d.kind]);
  const reused = [...byFile.values()].filter((kinds) => kinds.length > 1).flat();
  if (reused.length) {
    signals.push({ code: 'file_reused_in_application', severity: 'warning', kinds: reused });
  }

  if (input.kindsSeenElsewhere.length) {
    signals.push({
      code: 'file_seen_in_other_application',
      severity: 'warning',
      kinds: input.kindsSeenElsewhere,
    });
  }

  const limit = addDays(input.today, REVIEW_EXPIRY_WARNING_DAYS);
  const soon = input.documents.filter((d) => d.expiresOn !== null && d.expiresOn <= limit);
  if (soon.length) {
    signals.push({
      code: 'document_expires_soon',
      severity: 'info',
      kinds: soon.map((d) => d.kind),
    });
  }

  if (input.rejectedBefore > 0) {
    signals.push({ code: 'previous_rejections', severity: 'info', count: input.rejectedBefore });
  }
  if (!input.contactVerified) signals.push({ code: 'contact_unverified', severity: 'warning' });
  return signals;
}

function addDays(isoDate: string, days: number): string {
  const date = new Date(`${isoDate}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}
