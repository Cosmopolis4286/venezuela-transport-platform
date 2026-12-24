import type { ProblemReport } from '@vtp/shared-types';
import { describe, expect, it } from 'vitest';
import {
  agoLabel,
  averageResponseHours,
  countByKind,
  durationLabel,
  isLate,
  sortReports,
  waitedHours,
  whatsappNumber,
} from './problems';

const now = new Date('2026-12-24T12:00:00Z');
const report = (over: Partial<ProblemReport>): ProblemReport =>
  ({
    id: 'r',
    kind: 'other',
    status: 'open',
    resolution: null,
    createdAt: '2026-12-24T11:00:00Z',
    resolvedAt: null,
    history: [],
    ...over,
  }) as ProblemReport;

describe('agoLabel', () => {
  it('speaks in minutes, hours and days', () => {
    expect(agoLabel('2026-12-24T11:59:30Z', now)).toBe('hace 1 min');
    expect(agoLabel('2026-12-24T11:15:00Z', now)).toBe('hace 45 min');
    expect(agoLabel('2026-12-24T07:00:00Z', now)).toBe('hace 5 h');
    expect(agoLabel('2026-12-23T11:00:00Z', now)).toBe('hace 1 día');
    expect(agoLabel('2026-12-20T12:00:00Z', now)).toBe('hace 4 días');
  });
});

describe('late reports', () => {
  it('flags an open report waiting 48 h or more', () => {
    expect(isLate(report({ createdAt: '2026-12-22T11:00:00Z' }), now)).toBe(true);
    expect(isLate(report({ createdAt: '2026-12-23T11:00:00Z' }), now)).toBe(false);
  });
  it('never flags an answered one', () => {
    const answered = report({
      status: 'resolved',
      createdAt: '2026-12-01T00:00:00Z',
      resolvedAt: '2026-12-01T03:00:00Z',
    });
    expect(isLate(answered, now)).toBe(false);
    expect(waitedHours(answered, now)).toBe(3);
  });
});

describe('response time', () => {
  it('averages the answered reports', () => {
    const a = report({
      status: 'resolved',
      createdAt: '2026-12-01T00:00:00Z',
      resolvedAt: '2026-12-01T02:00:00Z',
    });
    const b = report({
      status: 'resolved',
      createdAt: '2026-12-01T00:00:00Z',
      resolvedAt: '2026-12-01T06:00:00Z',
    });
    expect(averageResponseHours([a, b], now)).toBe(4);
    expect(averageResponseHours([], now)).toBeNull();
  });
  it('labels a duration', () => {
    expect(durationLabel(0.2)).toBe('menos de 1 h');
    expect(durationLabel(5.4)).toBe('5 h');
    expect(durationLabel(72)).toBe('3 días');
  });
});

describe('lists', () => {
  const old = report({ id: 'old', createdAt: '2026-12-20T00:00:00Z' });
  const recent = report({ id: 'new', createdAt: '2026-12-24T00:00:00Z', kind: 'overcharged' });
  it('puts the oldest open report first and the newest answered one first', () => {
    expect(sortReports([recent, old], 'open').map((r) => r.id)).toEqual(['old', 'new']);
    expect(sortReports([old, recent], 'resolved').map((r) => r.id)).toEqual(['new', 'old']);
  });
  it('counts by kind', () => {
    expect(countByKind([old, recent, recent])).toEqual({ other: 1, overcharged: 2 });
  });
});

describe('whatsappNumber', () => {
  it('builds a wa.me number from a local phone', () => {
    expect(whatsappNumber('0414-123 4567')).toBe('584141234567');
    expect(whatsappNumber('+58 414 1234567')).toBe('584141234567');
    expect(whatsappNumber('123')).toBeNull();
  });
});
