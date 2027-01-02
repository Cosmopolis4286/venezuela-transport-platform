import { describe, expect, it } from 'vitest';
import { OSM_TILE_URL, tileConfig } from './map-tiles';

describe('tileConfig', () => {
  it('defaults to OpenStreetMap with its credit', () => {
    const c = tileConfig(undefined, undefined);
    expect(c.url).toBe(OSM_TILE_URL);
    expect(c.attribution).toContain('OpenStreetMap');
  });

  it('uses a provider address and adds its credit, escaped, next to the OpenStreetMap one', () => {
    const c = tileConfig(
      'https://api.maptiler.com/maps/streets/{z}/{x}/{y}.png?key=abc',
      'Map<b>Tiler',
    );
    expect(c.url).toBe('https://api.maptiler.com/maps/streets/{z}/{x}/{y}.png?key=abc');
    expect(c.attribution).toContain('OpenStreetMap');
    expect(c.attribution).toContain('Map&#60;b&#62;Tiler');
    expect(c.attribution).not.toContain('<b>');
  });

  it('ignores addresses that are not https or lack the tile placeholders', () => {
    for (const bad of [
      'http://t.example/{z}/{x}/{y}.png',
      'https://t.example/tiles.png',
      'https://t.example/{z}/{x}.png',
      'javascript:alert(1)',
      '',
    ]) {
      const c = tileConfig(bad, 'Provider');
      expect(c.url, bad).toBe(OSM_TILE_URL);
      expect(c.attribution, bad).not.toContain('Provider');
    }
  });
});
