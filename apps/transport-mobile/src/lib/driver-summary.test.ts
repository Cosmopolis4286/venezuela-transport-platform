import type { DriverSummary } from '@vtp/shared-types';
import { barHeights, summaryLine } from './driver-summary';

const totals = (t: Partial<DriverSummary['totals']>): DriverSummary['totals'] => ({
  trips: 0,
  passengers: 0,
  rides: 0,
  ridesFares: [],
  ...t,
});

describe('driver summary', () => {
  it('scales bars to the tallest and keeps small values visible', () => {
    expect(barHeights([0, 5, 10], 60)).toEqual([0, 30, 60]);
    expect(barHeights([1, 100], 60)).toEqual([4, 60]);
    expect(barHeights([0, 0])).toEqual([0, 0]);
  });

  it('says only what happened', () => {
    expect(summaryLine(totals({}))).toBe('Sin viajes ni carreras en estos días.');
    expect(summaryLine(totals({ trips: 1, passengers: 1 }))).toBe('1 viaje · 1 pasajero');
    expect(
      summaryLine(
        totals({
          trips: 3,
          passengers: 12,
          rides: 2,
          ridesFares: [{ currency: 'USD', amount: '12.50' }],
        }),
      ),
    ).toMatch(/^3 viajes · 12 pasajeros · 2 carreras: .*12[.,]50/);
  });

  it('speaks the language asked for', () => {
    expect(summaryLine(totals({}), 'en')).toBe('No trips or rides in these days.');
    expect(summaryLine(totals({ trips: 2, passengers: 1 }), 'pt-BR')).toBe(
      '2 viagens · 1 passageiro',
    );
  });
});
