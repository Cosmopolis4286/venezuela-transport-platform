import { describe, expect, it } from 'vitest';
import { embeddedMapUrl } from './driver-map';

describe('embeddedMapUrl', () => {
  it('centers a marker on the driver, in west,south,east,north order', () => {
    const url = new URL(embeddedMapUrl(8.3725, -62.642));
    expect(url.origin + url.pathname).toBe('https://www.openstreetmap.org/export/embed.html');
    expect(url.searchParams.get('marker')).toBe('8.37250,-62.64200');
    const [west, south, east, north] = url.searchParams.get('bbox')!.split(',').map(Number);
    expect(west).toBeLessThan(-62.642);
    expect(east).toBeGreaterThan(-62.642);
    expect(south).toBeLessThan(8.3725);
    expect(north).toBeGreaterThan(8.3725);
    expect(url.searchParams.get('layer')).toBe('mapnik');
  });
});
