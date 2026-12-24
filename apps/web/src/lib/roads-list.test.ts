import type { RoadReport } from '@vtp/shared-types';
import { describe, expect, it } from 'vitest';
import {
  filterReports,
  minutesBetween,
  parseRoadFilters,
  reportMapLink,
  sortReports,
  spanText,
  summarize,
} from './roads-list';

const report = (over: Partial<RoadReport>): RoadReport => ({
  id: 'r',
  category: 'delay',
  place: 'Puente Casacoima',
  note: null,
  status: 'pending',
  routeId: null,
  routeName: null,
  latitude: null,
  longitude: null,
  hasEvidence: false,
  createdAt: '2026-12-24T10:00:00Z',
  expiresAt: '2026-12-24T20:00:00Z',
  stillThere: 0,
  cleared: 0,
  myConfirmation: null,
  mine: false,
  ...over,
});
const f = (patch: object) => ({ ...parseRoadFilters({}), ...patch });

describe('roads list', () => {
  it('parses filters, ignoring unknown sorts and only values', () => {
    expect(parseRoadFilters({ q: ' puente ', sort: 'x', only: 'y' })).toEqual({
      q: 'puente',
      category: '',
      route: '',
      only: '',
      sort: 'relevance',
    });
    expect(parseRoadFilters({ only: 'verified', sort: 'recent' })).toMatchObject({
      only: 'verified',
      sort: 'recent',
    });
  });

  it('searches without accents and filters by category, route and verified', () => {
    const all = [
      report({ id: '1', place: 'Río Orinoco', category: 'water_low' }),
      report({ id: '2', routeName: 'Casacoima – Tucupita', status: 'verified' }),
    ];
    expect(filterReports(all, f({ q: 'rio' })).map((x) => x.id)).toEqual(['1']);
    expect(filterReports(all, f({ category: 'water_low' })).map((x) => x.id)).toEqual(['1']);
    expect(filterReports(all, f({ route: 'Casacoima – Tucupita' })).map((x) => x.id)).toEqual([
      '2',
    ]);
    expect(filterReports(all, f({ only: 'verified' })).map((x) => x.id)).toEqual(['2']);
  });

  it('puts verified, then serious, then recent first', () => {
    const list = [
      report({ id: 'old-delay', createdAt: '2026-12-24T08:00:00Z' }),
      report({ id: 'new-delay', createdAt: '2026-12-24T11:00:00Z' }),
      report({ id: 'blocked', category: 'blocked_road', createdAt: '2026-12-24T07:00:00Z' }),
      report({ id: 'checked', status: 'verified', createdAt: '2026-12-24T06:00:00Z' }),
    ];
    expect(sortReports(list, 'relevance').map((x) => x.id)).toEqual([
      'checked',
      'blocked',
      'new-delay',
      'old-delay',
    ]);
    expect(sortReports(list, 'recent')[0]!.id).toBe('new-delay');
  });

  it('sorts by net confirmations', () => {
    const list = [
      report({ id: 'a', stillThere: 2, cleared: 2 }),
      report({ id: 'b', stillThere: 5, cleared: 1 }),
    ];
    expect(sortReports(list, 'confirmed')[0]!.id).toBe('b');
  });

  it('summarizes, spans and links', () => {
    expect(
      summarize([
        report({ status: 'verified', routeName: 'A' }),
        report({ category: 'security', routeName: 'A' }),
      ]),
    ).toEqual({ total: 2, verified: 1, serious: 1, routes: 1 });
    const units = { min: 'min', h: 'h', d: 'd' };
    expect(spanText(0, units)).toBe('1 min');
    expect(spanText(125, units)).toBe('2 h');
    expect(spanText(3000, units)).toBe('2 d');
    expect(minutesBetween(new Date('2026-12-24T10:00:00Z'), new Date('2026-12-24T09:00:00Z'))).toBe(
      0,
    );
    expect(reportMapLink(report({}))).toBeNull();
    expect(reportMapLink(report({ latitude: 9.1, longitude: -62 }))).toContain('mlat=9.1&mlon=-62');
  });
});
