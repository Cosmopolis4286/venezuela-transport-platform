import type { Departure } from '@vtp/shared-types';
import { describe, expect, it } from 'vitest';
import { pickAlternatives } from './ride-alternatives.js';

const departure = (id: string, departsAt: string, extra: Partial<Departure> = {}): Departure =>
  ({
    scheduleId: id,
    serviceDate: '2026-12-27',
    mode: 'bus',
    operator: { tradeName: null, legalName: `Línea ${id}` },
    departsAt,
    fare: { amount: '2.50', currency: 'USD' },
    seatsAvailable: 5,
    serviceNotice: null,
    operationalStatus: 'confirmed',
    ...extra,
  }) as unknown as Departure;

describe('pickAlternatives', () => {
  const now = new Date('2026-12-27T10:00:00-04:00');

  it('keeps upcoming departures with seats, soonest first, at most three', () => {
    const picked = pickAlternatives(
      [
        departure('d', '2026-12-27T16:00:00-04:00'),
        departure('past', '2026-12-27T09:00:00-04:00'),
        departure('a', '2026-12-27T11:00:00-04:00'),
        departure('full', '2026-12-27T11:30:00-04:00', { seatsAvailable: 0 }),
        departure('c', '2026-12-27T14:00:00-04:00'),
        departure('b', '2026-12-27T12:00:00-04:00'),
      ],
      now,
    );
    expect(picked.map((p) => p.scheduleId)).toEqual(['a', 'b', 'c']);
    expect(picked[0]).toMatchObject({ operatorName: 'Línea a', fare: { amount: '2.50' } });
  });

  it('skips suspended routes and units that are not available', () => {
    const picked = pickAlternatives(
      [
        departure('x', '2026-12-27T11:00:00-04:00', {
          serviceNotice: { reason: 'road_closed' } as unknown as Departure['serviceNotice'],
        }),
        departure('y', '2026-12-27T12:00:00-04:00', { operationalStatus: 'vehicle_unavailable' }),
        departure('ok', '2026-12-27T13:00:00-04:00'),
      ],
      now,
    );
    expect(picked.map((p) => p.scheduleId)).toEqual(['ok']);
  });

  it('prefers the trade name', () => {
    const [first] = pickAlternatives(
      [
        departure('t', '2026-12-27T11:00:00-04:00', {
          operator: { tradeName: 'Expreso Delta', legalName: 'Transportes SA' } as never,
        }),
      ],
      now,
    );
    expect(first?.operatorName).toBe('Expreso Delta');
  });
});
