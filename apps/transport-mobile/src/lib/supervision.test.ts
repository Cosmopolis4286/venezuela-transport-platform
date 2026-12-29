import type { TripManifest } from '@vtp/shared-types';
import { boardingCount, soldPercent, tripProgress } from './supervision';

const p = (bookingStatus: string, boardedAt: string | null) => ({ bookingStatus, boardedAt });

describe('supervision helpers', () => {
  it('counts boarded passengers and ignores cancelled bookings', () => {
    const manifest = {
      passengers: [p('paid', 't'), p('paid', null), p('cancelled', null)],
    } as unknown as TripManifest;
    expect(boardingCount(manifest)).toEqual({ boarded: 1, total: 2 });
  });

  it('reads trip progress', () => {
    const base = { cancellation: null, departedAt: null, arrivedAt: null };
    expect(tripProgress(base).label).toBe('Por salir');
    expect(tripProgress({ ...base, departedAt: 't' }).label).toBe('En camino');
    expect(tripProgress({ ...base, departedAt: 't', arrivedAt: 'u' }).label).toBe('Llegó');
    expect(tripProgress({ ...base, cancellation: { reason: 'x', at: 'y' } }).label).toBe(
      'Cancelada',
    );
  });

  it('computes the sold percentage', () => {
    expect(soldPercent({ soldSeats: 9, capacity: 36 })).toBe(25);
    expect(soldPercent({ soldSeats: 0, capacity: 0 })).toBe(0);
  });
});

describe('tripProgress in other languages', () => {
  it('follows the language asked for', () => {
    const base = { cancellation: null, departedAt: null, arrivedAt: null };
    expect(tripProgress(base, 'en').label).toBe('About to leave');
    expect(tripProgress({ ...base, departedAt: 't' }, 'pt-BR').label).toBe('A caminho');
  });
});
