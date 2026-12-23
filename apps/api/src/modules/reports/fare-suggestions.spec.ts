import type { CostedTrip, RouteForFares } from './fare-suggestions.js';
import { suggestFares } from './fare-suggestions.js';

const trip = (tripId: string, cost: number, km = 100): CostedTrip => ({
  tripId,
  currency: 'USD',
  cost,
  km,
});
const route = (over: Partial<RouteForFares> = {}): RouteForFares => ({
  routeId: 'r1',
  routeName: 'Caracas → Mérida',
  distanceKm: '400',
  averageSeats: 20,
  currentFare: { USD: '9.00' },
  ...over,
});

describe('suggestFares', () => {
  it('prices a route from the company cost per kilometer and its usual passengers', () => {
    // 3 trips: 30 USD over 300 km => 0.10 per km; 400 km => 40 per trip; 20 passengers => 2.00.
    const report = suggestFares([trip('a', 10), trip('b', 10), trip('c', 10)], [route()], 90);
    expect(report.tripsWithCosts).toBe(3);
    expect(report.suggestions).toEqual([
      {
        routeId: 'r1',
        routeName: 'Caracas → Mérida',
        distanceKm: '400',
        currency: 'USD',
        costPerKm: '0.100',
        averageSeats: '20.0',
        breakEvenFare: '2.00',
        currentFare: '9.00',
      },
    ]);
  });

  it('suggests nothing before enough departures shared costs', () => {
    const report = suggestFares([trip('a', 10), trip('b', 10)], [route()], 90);
    expect(report.suggestions).toEqual([]);
  });

  it('says why a route cannot be priced', () => {
    const costs = [trip('a', 10), trip('b', 10), trip('c', 10)];
    const report = suggestFares(
      costs,
      [
        route({ routeId: 'x', distanceKm: null }),
        route({ routeId: 'y', averageSeats: null }),
        route({ routeId: 'z', currentFare: {} }),
      ],
      90,
    );
    expect(report.missing).toEqual([
      { routeId: 'x', routeName: 'Caracas → Mérida', reason: 'no_km' },
      { routeId: 'y', routeName: 'Caracas → Mérida', reason: 'no_sales' },
    ]);
    expect(report.suggestions.map((s) => [s.routeId, s.currentFare])).toEqual([['z', null]]);
  });
});
