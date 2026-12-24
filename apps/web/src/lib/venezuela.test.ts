import { describe, expect, it } from 'vitest';
import { VENEZUELA_STATES, VENEZUELA_STATE_NAMES } from './venezuela';

describe('VENEZUELA_STATES', () => {
  it('lists the 23 states, the capital district and the federal dependencies', () => {
    expect(VENEZUELA_STATE_NAMES).toHaveLength(25);
    expect(VENEZUELA_STATE_NAMES).toContain('Delta Amacuro');
    expect(VENEZUELA_STATE_NAMES).toContain('Distrito Capital');
  });
  it('has at least one city per state and fits what the API accepts', () => {
    for (const [state, cities] of Object.entries(VENEZUELA_STATES)) {
      expect(cities.length).toBeGreaterThan(0);
      expect(state.length).toBeLessThanOrEqual(60);
      for (const city of cities) expect(city.length).toBeLessThanOrEqual(80);
    }
  });
});
