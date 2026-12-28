/**
 * Proposals to a transport company (ADR-332): the platform's staff keep the data of one company
 * (name, RIF, routes, commission, dates…) and print from it the pilot agreement, the commercial
 * proposal and the "what to bring" sheet. Nothing here is sent to the company; it is paper.
 */

export const PROPOSAL_SETTLEMENT_FREQUENCIES = ['weekly', 'biweekly'] as const;
export type ProposalSettlementFrequency = (typeof PROPOSAL_SETTLEMENT_FREQUENCIES)[number];

export const PROPOSAL_SETTLEMENT_LABELS: Record<ProposalSettlementFrequency, string> = {
  weekly: 'cada semana',
  biweekly: 'cada 15 días',
};

export const PROPOSAL_DOCUMENTS = ['acuerdo', 'propuesta', 'lista'] as const;
export type ProposalDocument = (typeof PROPOSAL_DOCUMENTS)[number];

export const PROPOSAL_DOCUMENT_LABELS: Record<ProposalDocument, string> = {
  acuerdo: 'Acuerdo de piloto',
  propuesta: 'Propuesta comercial',
  lista: 'Hoja «qué traer»',
};

export const PROPOSAL_LIMITS = {
  textLength: 300,
  routesLength: 600,
  minDurationDays: 7,
  maxDurationDays: 365,
  minNoticeDays: 1,
  maxNoticeDays: 90,
} as const;

/** What staff write down for one company; blank text prints as a line to fill in by hand. */
export interface ProposalInput {
  /** Internal name to find it again, e.g. «TransDelta – piloto». Not printed. */
  title: string;
  vtpName: string;
  vtpRif: string;
  vtpAddress: string;
  companyName: string;
  companyRif: string;
  companyAddress: string;
  representativeName: string;
  representativeId: string;
  /** One route per line, e.g. «San Félix → Tucupita». */
  routes: string;
  /** `YYYY-MM-DD`, or null to leave it blank. */
  startDate: string | null;
  durationDays: number;
  /** Commission (percent of the tickets sold by the platform) during the pilot, e.g. `8`. */
  pilotCommissionPercent: string;
  /** Commission afterwards if they continue; blank leaves it to be agreed in writing. */
  afterCommissionPercent: string;
  settlementFrequency: ProposalSettlementFrequency;
  supportChannel: string;
  supportHours: string;
  noticeDays: number;
  /** Which refund policy applies, e.g. «la estándar de la plataforma». */
  refundPolicy: string;
  /** Whether VTP may name the company as part of the pilot without asking again. */
  mayNameCompany: boolean;
  jurisdiction: string;
  /** City where it is signed. */
  city: string;
}

export interface Proposal extends ProposalInput {
  id: string;
  createdAt: string;
  updatedAt: string;
  /** Name of the staff member who wrote it. */
  createdBy: string | null;
}

export interface ProposalSummary {
  id: string;
  title: string;
  companyName: string;
  updatedAt: string;
}

/** A percentage as the person typed it («8», «7,5»); null when it is not between 0 and 100. */
export function parsePercent(value: string): number | null {
  const text = value.trim().replace(',', '.').replace(/\s*%$/, '');
  if (!/^\d{1,3}(\.\d{1,2})?$/.test(text)) return null;
  const n = Number(text);
  return n >= 0 && n <= 100 ? n : null;
}

/** «8 %», «7,5 %» (Spanish decimal comma) or null. */
export function formatPercent(value: string): string | null {
  const n = parsePercent(value);
  return n === null ? null : `${String(n).replace('.', ',')} %`;
}

/** The routes of a proposal, one per non-empty line. */
export function proposalRoutes(routes: string): string[] {
  return routes
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
}

const MONTHS = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
];

/** `2027-01-15` → «15 de enero de 2027» (read as written: no time zone shifts the day). */
export function proposalDate(value: string | null): string | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value ?? '');
  if (!match) return null;
  return `${Number(match[3])} de ${MONTHS[Number(match[2]) - 1]} de ${match[1]}`;
}
