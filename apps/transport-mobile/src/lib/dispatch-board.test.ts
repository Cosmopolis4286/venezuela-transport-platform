import type { DispatchBoard, DispatchDeparture } from '@vtp/shared-types';
import { departureState, fittingVehicles, routeEnds, shiftDate } from './dispatch-board';

const base = {
  scheduleId: 's',
  mode: 'bus',
  seatLayoutId: 'L1',
  vehicle: null,
  driver: null,
  departedAt: null,
  arrivedAt: null,
  cancellation: null,
} as unknown as DispatchDeparture;

describe('dispatch board helpers', () => {
  it('moves a date across month ends', () => {
    expect(shiftDate('2026-12-31', 1)).toBe('2027-01-01');
    expect(shiftDate('2026-03-01', -1)).toBe('2026-02-28');
  });

  it('keeps only vehicles of the mode and seat map', () => {
    const vehicles = [
      { id: 'a', mode: 'bus', seatLayoutId: 'L1' },
      { id: 'b', mode: 'bus', seatLayoutId: 'L2' },
      { id: 'c', mode: 'bus', seatLayoutId: null },
      { id: 'd', mode: 'car', seatLayoutId: 'L1' },
    ] as unknown as DispatchBoard['vehicles'];
    const fit = fittingVehicles({ vehicles } as DispatchBoard, base).map((v) => v.id);
    expect(fit).toEqual(['a', 'c']);
  });

  it('reads the state of a departure', () => {
    expect(departureState(base).label).toBe('Sin asignar');
    expect(departureState({ ...base, cancellation: { reason: 'x', at: 'y' } }).label).toBe(
      'Cancelada',
    );
    expect(departureState({ ...base, departedAt: 't' }).label).toBe('En camino');
    expect(departureState({ ...base, departedAt: 't', arrivedAt: 'u' }).label).toBe('Llegó');
  });

  it('splits a route name into its two ends', () => {
    expect(routeEnds('Caracas → Valencia')).toEqual({ from: 'Caracas', to: 'Valencia' });
    expect(routeEnds('Caracas → Maracay → Valencia')).toEqual({ from: 'Caracas', to: 'Valencia' });
    expect(routeEnds('Ruta 5')).toEqual({ from: 'Ruta 5', to: '' });
  });
});
