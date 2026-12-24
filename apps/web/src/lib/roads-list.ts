import type { RoadReport, RoadReportCategory } from '@vtp/shared-types';
import { fold } from './routes-list';

/** What can stop a trip, as opposed to slow it down: these go first and are marked (ADR-264). */
export const SERIOUS_CATEGORIES: readonly RoadReportCategory[] = [
  'blocked_road',
  'bridge_damaged',
  'service_suspended',
  'security',
  'dock_closed',
];

export const ROAD_SORTS = ['relevance', 'recent', 'confirmed'] as const;
export type RoadSort = (typeof ROAD_SORTS)[number];

export interface RoadFilters {
  q: string;
  category: string;
  route: string;
  /** `verified` shows only the checked notices. */
  only: string;
  sort: RoadSort;
}

const first = (value: string | string[] | undefined) =>
  (Array.isArray(value) ? value[0] : value)?.trim().slice(0, 80) ?? '';

/** The filters in the address of `/estado-vias`; anything unknown is ignored. */
export function parseRoadFilters(
  params: Record<string, string | string[] | undefined>,
): RoadFilters {
  const sort = first(params.sort);
  return {
    q: first(params.q),
    category: first(params.category),
    route: first(params.route),
    only: first(params.only) === 'verified' ? 'verified' : '',
    sort: (ROAD_SORTS as readonly string[]).includes(sort) ? (sort as RoadSort) : 'relevance',
  };
}

export const isSerious = (report: Pick<RoadReport, 'category'>) =>
  SERIOUS_CATEGORIES.includes(report.category);

export function filterReports(reports: RoadReport[], filters: RoadFilters): RoadReport[] {
  const words = fold(filters.q).split(/\s+/).filter(Boolean);
  return reports.filter((report) => {
    if (filters.category && report.category !== filters.category) return false;
    if (filters.route && report.routeName !== filters.route) return false;
    if (filters.only === 'verified' && report.status !== 'verified') return false;
    if (words.length === 0) return true;
    const text = fold(`${report.place} ${report.routeName ?? ''} ${report.note ?? ''}`);
    return words.every((word) => text.includes(word));
  });
}

const time = (report: RoadReport) => new Date(report.createdAt).getTime();
/** People who say it is still there, minus those who say it passed. */
const net = (report: RoadReport) => report.stillThere - report.cleared;

/**
 * `relevance`: checked first, then the ones that stop a trip, then the most recent.
 * `recent`: newest first. `confirmed`: most "still there" net of "already passed".
 */
export function sortReports(reports: RoadReport[], sort: RoadSort): RoadReport[] {
  const compare = (a: RoadReport, b: RoadReport) => {
    if (sort === 'recent') return time(b) - time(a);
    if (sort === 'confirmed') return net(b) - net(a) || time(b) - time(a);
    return (
      Number(b.status === 'verified') - Number(a.status === 'verified') ||
      Number(isSerious(b)) - Number(isSerious(a)) ||
      time(b) - time(a)
    );
  };
  return [...reports].sort(compare);
}

export interface RoadSummary {
  total: number;
  verified: number;
  serious: number;
  routes: number;
}

export function summarize(reports: RoadReport[]): RoadSummary {
  return {
    total: reports.length,
    verified: reports.filter((report) => report.status === 'verified').length,
    serious: reports.filter(isSerious).length,
    routes: new Set(reports.map((report) => report.routeName).filter(Boolean)).size,
  };
}

/** Whole minutes between two instants, never negative. */
export const minutesBetween = (from: Date, to: Date) =>
  Math.max(0, Math.round((to.getTime() - from.getTime()) / 60_000));

/** `5 min`, `3 h`, `2 d`: the unit words come from the messages. */
export function spanText(minutes: number, units: { min: string; h: string; d: string }): string {
  if (minutes < 60) return `${Math.max(1, minutes)} ${units.min}`;
  if (minutes < 60 * 24) return `${Math.floor(minutes / 60)} ${units.h}`;
  return `${Math.floor(minutes / (60 * 24))} ${units.d}`;
}

/** A link that opens the point in a map app; null while the report has no coordinates. */
export function reportMapLink(report: Pick<RoadReport, 'latitude' | 'longitude'>): string | null {
  if (report.latitude === null || report.longitude === null) return null;
  return `https://www.openstreetmap.org/?mlat=${report.latitude}&mlon=${report.longitude}#map=15/${report.latitude}/${report.longitude}`;
}
