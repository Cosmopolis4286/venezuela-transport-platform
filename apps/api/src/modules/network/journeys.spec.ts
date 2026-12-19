import type { Departure } from '@vtp/shared-types';
import { describe, expect, it } from 'vitest';
import {
  connect,
  distanceMeters,
  MAX_JOURNEYS,
  MAX_TRANSFER_PAIRS,
  rankJourneys,
  transferPairs,
} from './journeys.js';

const stop = (id: string) => ({ id, name: id, city: id }) as Departure['from'];

function leg(
  scheduleId: string,
  from: string,
  to: string,
  departsAt: string,
  arrivesAt: string,
  extra: Partial<Departure> = {},
): Departure {
  return {
    scheduleId,
    serviceDate: departsAt.slice(0, 10),
    operator: { id: `op-${scheduleId}` },
    from: stop(from),
    to: stop(to),
    departsAt,
    arrivesAt,
    seatsAvailable: 5,
    fare: { amount: '10.00', currency: 'USD' },
    serviceNotice: null,
    ...extra,
  } as Departure;
}

const first = leg('a', 'X', 'M', '2026-10-19T08:00:00-04:00', '2026-10-19T10:00:00-04:00');

describe('connect', () => {
  it('joins two legs with enough time to change', () => {
    const second = leg('b', 'M', 'Y', '2026-10-19T11:00:00-04:00', '2026-10-19T13:00:00-04:00');
    const [journey] = connect([first], [second]);
    expect(journey).toMatchObject({
      id: 'a:2026-10-19>b:2026-10-19',
      waitMinutes: 60,
      totalMinutes: 300,
      departsAt: first.departsAt,
      arrivesAt: second.arrivesAt,
      sameOperator: false,
    });
    expect(journey?.transfer.id).toBe('M');
  });

  it('refuses a connection tighter than the minimum or longer than the maximum', () => {
    const tight = leg('b', 'M', 'Y', '2026-10-19T10:30:00-04:00', '2026-10-19T12:00:00-04:00');
    const late = leg('c', 'M', 'Y', '2026-10-19T19:00:00-04:00', '2026-10-19T21:00:00-04:00');
    expect(connect([first], [tight, late])).toEqual([]);
  });

  it('keeps only the earliest valid second leg', () => {
    const early = leg('b', 'M', 'Y', '2026-10-19T11:00:00-04:00', '2026-10-19T13:00:00-04:00');
    const later = leg('c', 'M', 'Y', '2026-10-19T12:00:00-04:00', '2026-10-19T14:00:00-04:00');
    expect(connect([first], [later, early]).map((j) => j.legs[1].scheduleId)).toEqual(['b']);
  });

  it('skips legs that cannot be sold', () => {
    const full = leg('b', 'M', 'Y', '2026-10-19T11:00:00-04:00', '2026-10-19T13:00:00-04:00', {
      seatsAvailable: 0,
    });
    const unpriced = leg('c', 'M', 'Y', '2026-10-19T11:30:00-04:00', '2026-10-19T13:30:00-04:00', {
      fare: null,
    });
    const paused = leg('d', 'M', 'Y', '2026-10-19T11:40:00-04:00', '2026-10-19T13:40:00-04:00', {
      serviceNotice: { reason: 'sin combustible', since: '2026-10-19T06:00:00.000Z' },
    });
    expect(connect([first], [full, unpriced, paused])).toEqual([]);
  });

  it('marks legs of the same operator', () => {
    const same = leg('b', 'M', 'Y', '2026-10-19T11:00:00-04:00', '2026-10-19T13:00:00-04:00', {
      operator: first.operator,
    });
    expect(connect([first], [same])[0]?.sameOperator).toBe(true);
  });

  it('does not offer the same schedule twice as a connection', () => {
    const same = leg('a', 'M', 'Y', '2026-10-19T11:00:00-04:00', '2026-10-19T13:00:00-04:00');
    expect(connect([first], [same])).toEqual([]);
  });
});

describe('rankJourneys', () => {
  it('orders by arrival, drops duplicates and caps the list', () => {
    const make = (n: number) => {
      const hour = String(8 + (n % 12)).padStart(2, '0');
      const l1 = leg(
        `a${n}`,
        'X',
        'M',
        `2026-10-19T${hour}:00:00-04:00`,
        `2026-10-19T${hour}:30:00-04:00`,
      );
      const l2 = leg(
        `b${n}`,
        'M',
        'Y',
        `2026-10-19T${hour}:50:00-04:00`,
        `2026-10-19T${hour}:59:00-04:00`,
      );
      return connect([{ ...l1, arrivesAt: `2026-10-19T${hour}:00:00-04:00` }], [l2])[0]!;
    };
    const all = Array.from({ length: 15 }, (_, n) => make(n));
    const ranked = rankJourneys([...all, all[0]!]);
    expect(ranked).toHaveLength(MAX_JOURNEYS);
    expect(ranked.map((j) => j.arrivesAt)).toEqual([...ranked.map((j) => j.arrivesAt)].sort());
    expect(new Set(ranked.map((j) => j.id)).size).toBe(MAX_JOURNEYS);
  });
});

describe('walking between nearby stops (ADR-143)', () => {
  // About 0.0027 degrees of latitude is 300 m.
  const here = { x: -68.0, y: 10.16 };
  const near = { x: -68.0, y: 10.1627 };
  const far = { x: -68.0, y: 10.17 };

  it('measures straight-line meters', () => {
    expect(Math.round(distanceMeters(here, near))).toBeGreaterThan(290);
    expect(Math.round(distanceMeters(here, near))).toBeLessThan(310);
    expect(distanceMeters(here, here)).toBe(0);
  });

  it('pairs the same stop first, then a near one, never a far one or the ends', () => {
    const locations = new Map([
      ['m', here],
      ['n', near],
      ['f', far],
    ]);
    expect(transferPairs(['m', 'x'], ['m', 'n', 'f'], locations, ['x'])).toEqual([
      { arriveId: 'm', departId: 'm', walkMeters: 0 },
      { arriveId: 'm', departId: 'n', walkMeters: expect.any(Number) },
    ]);
    expect(transferPairs(['m'], ['n'], new Map([['m', here]]), [])).toEqual([]);
    expect(transferPairs(['m'], ['f'], locations, [])).toEqual([]);
  });

  it('keeps at most a handful of places to change', () => {
    const ids = ['a', 'b', 'c', 'd', 'e', 'f', 'g'];
    expect(transferPairs(ids, ids, new Map(), [])).toHaveLength(MAX_TRANSFER_PAIRS);
  });

  it('asks for more time to change when the second stop is a walk away', () => {
    const second = leg('b', 'N', 'Y', '2026-10-19T10:50:00-04:00', '2026-10-19T13:00:00-04:00');
    // Arrives 10:00: 50 minutes is enough at the same stop, but 300 m adds 5 minutes of walking.
    expect(connect([first], [second], 0)).toHaveLength(1);
    expect(connect([first], [second], 300)).toHaveLength(1);
    const tight = leg('c', 'N', 'Y', '2026-10-19T10:47:00-04:00', '2026-10-19T13:00:00-04:00');
    expect(connect([first], [tight], 0)).toHaveLength(1);
    expect(connect([first], [tight], 300)).toEqual([]);
    const [journey] = connect([first], [second], 300);
    expect(journey).toMatchObject({ walkMeters: 300 });
    expect(journey?.transfer.id).toBe('M');
    expect(journey?.transferTo.id).toBe('N');
  });
});
