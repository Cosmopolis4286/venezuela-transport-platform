import type { Stop } from '@vtp/shared-types';
import { filterStops, nearestStop, STOP_LIST_PREVIEW } from './nearest-stop';

const stop = (name: string, city: string, latitude: number | null, longitude: number | null) =>
  ({ id: name, name, city, latitude, longitude }) as unknown as Stop;

const stops = [
  stop('Plaza', 'El Triunfo', 8.2, -62.6),
  stop('Terminal', 'San Félix', 8.35, -62.65),
  stop('Sin mapa', 'Piacoa', null, null),
];

describe('nearestStop', () => {
  it('picks the closest stop with coordinates', () => {
    const near = nearestStop(stops, { latitude: 8.34, longitude: -62.65 });
    expect(near?.stop.name).toBe('Terminal');
    expect(near!.km).toBeLessThan(2);
  });
  it('gives nothing when the closest is too far', () => {
    expect(nearestStop(stops, { latitude: 10.5, longitude: -66.9 })).toBeNull();
  });
  it('gives nothing without stops that have coordinates', () => {
    expect(nearestStop([stops[2]!], { latitude: 8.3, longitude: -62.6 })).toBeNull();
  });
});

describe('filterStops', () => {
  const many = Array.from({ length: 10 }, (_, i) =>
    stop(`Parada ${i}`, i < 5 ? 'Tucupita' : 'Piacoa', 1, 1),
  );
  it('shows the first few until the passenger types', () => {
    expect(filterStops(many, '  ')).toHaveLength(STOP_LIST_PREVIEW);
  });
  it('matches name or city ignoring case', () => {
    expect(filterStops(many, 'tucu')).toHaveLength(5);
    expect(filterStops(many, 'PARADA 7').map((s) => s.name)).toEqual(['Parada 7']);
  });
});
