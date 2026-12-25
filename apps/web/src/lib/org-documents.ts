import type {
  OrganizationDocument,
  OrganizationDocumentKind,
  OrganizationDocumentsResponse,
} from '@vtp/shared-types';

export type DocumentState =
  'missing' | 'rejected' | 'expired' | 'expiring' | 'pending' | 'accepted';

/** Days from `today` to a date (`YYYY-MM-DD`); negative once past. */
export function daysUntil(date: string, today: string): number {
  return Math.round(
    (Date.parse(`${date}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000,
  );
}

/** What the owner has to do about one required paper, most urgent first (see `STATE_ORDER`). */
export function documentState(
  document: OrganizationDocument | undefined,
  today: string,
): DocumentState {
  if (!document) return 'missing';
  if (document.status === 'rejected') return 'rejected';
  if (document.expiresOn) {
    const days = daysUntil(document.expiresOn, today);
    if (days < 0) return 'expired';
    if (days <= 30 && document.status === 'accepted') return 'expiring';
  }
  return document.status === 'pending' ? 'pending' : 'accepted';
}

const STATE_ORDER: DocumentState[] = [
  'missing',
  'rejected',
  'expired',
  'expiring',
  'pending',
  'accepted',
];

export interface DocumentRow {
  kind: OrganizationDocumentKind;
  document: OrganizationDocument | undefined;
  state: DocumentState;
}

/** The required papers with what each needs, those that need you first. */
export function documentRows(result: OrganizationDocumentsResponse, today: string): DocumentRow[] {
  return result.required
    .map((kind) => {
      const document = result.documents.find((d) => d.kind === kind);
      return { kind, document, state: documentState(document, today) };
    })
    .sort((a, b) => STATE_ORDER.indexOf(a.state) - STATE_ORDER.indexOf(b.state));
}

/** "2 de 4 listos · 1 falta · 1 en revisión" — what is left, in the owner's words. */
export function documentProgress(rows: readonly DocumentRow[]): string {
  const count = (...states: DocumentState[]) => rows.filter((r) => states.includes(r.state)).length;
  const ready = count('accepted', 'expiring');
  const parts = [`${ready} de ${rows.length} listos`];
  const missing = count('missing');
  if (missing) parts.push(missing === 1 ? '1 falta' : `${missing} faltan`);
  const fix = count('rejected', 'expired');
  if (fix) parts.push(fix === 1 ? '1 por corregir' : `${fix} por corregir`);
  const review = count('pending');
  if (review) parts.push(`${review} en revisión`);
  return parts.join(' · ');
}

/** "Vence hoy", "Vence mañana" or "Vence en N días". */
export function expiryLabel(date: string, today: string): string {
  const days = daysUntil(date, today);
  return days <= 0 ? 'Vence hoy' : days === 1 ? 'Vence mañana' : `Vence en ${days} días`;
}
