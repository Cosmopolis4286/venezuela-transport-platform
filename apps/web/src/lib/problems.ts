import type { ProblemKind, ProblemReport } from '@vtp/shared-types';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** A report waiting this long (or more) for an answer is flagged as late. */
export const LATE_AFTER_HOURS = 48;

/** "hace 5 min", "hace 3 h", "hace 2 días": how long ago something happened. */
export function agoLabel(iso: string, now: Date): string {
  const ms = Math.max(0, now.getTime() - new Date(iso).getTime());
  if (ms < HOUR) return `hace ${Math.max(1, Math.floor(ms / MINUTE))} min`;
  if (ms < DAY) return `hace ${Math.floor(ms / HOUR)} h`;
  const days = Math.floor(ms / DAY);
  return `hace ${days} ${days === 1 ? 'día' : 'días'}`;
}

/** Whole hours a report has waited (or took) for its answer. */
export function waitedHours(report: Pick<ProblemReport, 'createdAt' | 'resolvedAt'>, now: Date) {
  const end = report.resolvedAt ? new Date(report.resolvedAt) : now;
  return Math.max(0, (end.getTime() - new Date(report.createdAt).getTime()) / HOUR);
}

export const isLate = (report: ProblemReport, now: Date) =>
  report.status === 'open' && waitedHours(report, now) >= LATE_AFTER_HOURS;

/** "menos de 1 h", "5 h", "2 días" — for the average answer time. */
export function durationLabel(hours: number): string {
  if (hours < 1) return 'menos de 1 h';
  if (hours < 48) return `${Math.round(hours)} h`;
  return `${Math.round(hours / 24)} días`;
}

/** Average hours it took to answer; null when nothing was answered yet. */
export function averageResponseHours(resolved: ProblemReport[], now: Date): number | null {
  const answered = resolved.filter((r) => r.resolvedAt);
  if (answered.length === 0) return null;
  return answered.reduce((sum, r) => sum + waitedHours(r, now), 0) / answered.length;
}

/** Oldest first for what is waiting (it is the most urgent); newest first for what is done. */
export function sortReports(
  reports: ProblemReport[],
  status: 'open' | 'resolved',
): ProblemReport[] {
  const sign = status === 'open' ? 1 : -1;
  return [...reports].sort(
    (a, b) => sign * (new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()),
  );
}

/** How many reports of each kind, for the filter chips. */
export function countByKind(reports: ProblemReport[]): Partial<Record<ProblemKind, number>> {
  const counts: Partial<Record<ProblemKind, number>> = {};
  for (const report of reports) counts[report.kind] = (counts[report.kind] ?? 0) + 1;
  return counts;
}

/** A starting point for the answer, per kind of problem; the operator edits it before sending. */
export const REPLY_TEMPLATES: Record<ProblemKind, string[]> = {
  overcharged: [
    'Revisamos el cobro y corresponde a la tarifa publicada. Si tienes el comprobante, escríbenos y lo revisamos juntos.',
    'Tienes razón: te cobramos de más. Te devolvemos la diferencia; la verás reflejada pronto.',
  ],
  incomplete_route: [
    'Lamentamos que no completaran tu ruta. Ya hablamos con el conductor y vamos a corregirlo.',
  ],
  did_not_leave: [
    'La salida fue cancelada y lamentamos el inconveniente. Te devolvemos el pago completo.',
    'La salida se retrasó por una falla del vehículo. Gracias por tu paciencia: ya tomamos medidas.',
  ],
  unsafe_driving: [
    'Gracias por avisarnos. Hablamos con el conductor y revisaremos su servicio; tu reporte quedó registrado.',
  ],
  other: ['Gracias por escribirnos. Revisamos tu caso y ya tomamos medidas.'],
};

/** Digits only, with Venezuela's +58 when the number starts with 0: for a `wa.me` link. */
export function whatsappNumber(phone: string): string | null {
  const digits = phone.replace(/\D/g, '');
  if (digits.length < 10) return null;
  if (digits.startsWith('58')) return digits;
  return digits.startsWith('0') ? `58${digits.slice(1)}` : `58${digits}`;
}
