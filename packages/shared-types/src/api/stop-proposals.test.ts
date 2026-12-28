import { describe, expect, it } from 'vitest';
import { insideVenezuela } from './stop-proposals.js';

describe('insideVenezuela', () => {
  it.each([
    ['Caracas', 10.5, -66.9],
    ['Ciudad Bolívar', 8.12, -63.55],
    ['Maracaibo', 10.65, -71.64],
    ['Tumeremo', 7.3, -61.5],
    ['Santa Elena de Uairén', 4.6, -61.1],
    ['San Carlos de Río Negro', 1.92, -67.07],
    ['Puerto Ayacucho', 5.66, -67.62],
    ['San Antonio del Táchira', 7.81, -72.45],
    ['Güiria', 10.57, -62.3],
    ['La Asunción (Margarita)', 11.03, -63.86],
    ['Gran Roque (Los Roques)', 11.95, -66.67],
  ])('accepts %s', (_name, latitude, longitude) => {
    expect(insideVenezuela(latitude, longitude)).toBe(true);
  });

  it.each([
    ['the Guajira sea', 11.9, -73.3],
    ['Riohacha', 11.54, -72.9],
    ['Bogotá', 4.7, -74.07],
    ['Georgetown, Guyana', 6.8, -58.15],
    ['Boa Vista, Brazil', 2.82, -60.67],
    ['Port of Spain', 10.65, -61.5],
    ['the Caribbean', 13.5, -67],
    ['the Atlantic', 9, -56],
    ['the Equator', 0, -66],
  ])('refuses %s', (_name, latitude, longitude) => {
    expect(insideVenezuela(latitude, longitude)).toBe(false);
  });

  it('refuses anything that is not a coordinate', () => {
    expect(insideVenezuela(Number.NaN, -66)).toBe(false);
    expect(insideVenezuela(8, Number.NaN)).toBe(false);
  });
});
