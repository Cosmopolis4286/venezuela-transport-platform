import type { CatalogTerminal } from '@vtp/shared-types';
import { describe, expect, it } from 'vitest';
import {
  filterTerminals,
  groupByState,
  mapLink,
  parseTerminalFilters,
  sortTerminals,
} from './terminals-list';

const term = (over: Partial<CatalogTerminal>): CatalogTerminal => ({
  id: 't',
  name: 'Terminal',
  city: 'Tucupita',
  state: 'Delta Amacuro',
  address: null,
  kind: 'terminal',
  latitude: null,
  longitude: null,
  routes: 1,
  companies: 1,
  ...over,
});

describe('terminals list', () => {
  it('parses filters, ignoring unknown sorts', () => {
    expect(parseTerminalFilters({ q: ' ter ', sort: 'x' })).toEqual({
      q: 'ter',
      state: '',
      kind: '',
      sort: 'place',
    });
    expect(parseTerminalFilters({ sort: 'routes' }).sort).toBe('routes');
  });

  it('searches name, city and address without accents, and filters state and kind', () => {
    const all = [
      term({ id: '1', name: 'Terminal Mérida', city: 'Mérida', state: 'Mérida' }),
      term({ id: '2', name: 'Muelle', kind: 'dock', address: 'Av. del Río' }),
    ];
    const f = (patch: object) => ({ ...parseTerminalFilters({}), ...patch });
    expect(filterTerminals(all, f({ q: 'merida' })).map((x) => x.id)).toEqual(['1']);
    expect(filterTerminals(all, f({ q: 'rio' })).map((x) => x.id)).toEqual(['2']);
    expect(filterTerminals(all, f({ kind: 'dock' })).map((x) => x.id)).toEqual(['2']);
    expect(filterTerminals(all, f({ state: 'Mérida' })).map((x) => x.id)).toEqual(['1']);
  });

  it('sorts by place or by the busiest and groups by state', () => {
    const list = [
      term({ id: 'a', name: 'A', state: 'Zulia', routes: 9 }),
      term({ id: 'b', name: 'B', state: 'Apure', routes: 2, companies: 5 }),
    ];
    expect(sortTerminals(list, 'place').map((x) => x.id)).toEqual(['b', 'a']);
    expect(sortTerminals(list, 'routes').map((x) => x.id)).toEqual(['a', 'b']);
    expect(sortTerminals(list, 'companies')[0]!.id).toBe('b');
    expect(groupByState(sortTerminals(list, 'place')).map(([state]) => state)).toEqual([
      'Apure',
      'Zulia',
    ]);
  });

  it('builds a map link only with coordinates', () => {
    expect(mapLink(term({}))).toBeNull();
    expect(mapLink(term({ latitude: 9.06, longitude: -62.05 }))).toContain('mlat=9.06&mlon=-62.05');
  });
});
