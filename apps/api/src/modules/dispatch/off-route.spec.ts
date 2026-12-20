import { metersOffRoute } from './off-route.js';

// Two stops about 11 km apart along a parallel (same latitude).
const path = [
  { x: -62.5, y: 8.3 },
  { x: -62.4, y: 8.3 },
];

describe('metersOffRoute', () => {
  it('is about zero on the line and at its ends', () => {
    expect(metersOffRoute({ x: -62.45, y: 8.3 }, path)).toBeLessThan(1);
    expect(metersOffRoute({ x: -62.5, y: 8.3 }, path)).toBeLessThan(1);
  });

  it('measures the side distance from the line', () => {
    // 0.01 degrees of latitude is about 1.1 km.
    const meters = metersOffRoute({ x: -62.45, y: 8.31 }, path)!;
    expect(meters).toBeGreaterThan(1_100);
    expect(meters).toBeLessThan(1_120);
  });

  it('measures from the nearest end beyond the segment', () => {
    // 0.01 degrees of longitude past the end, on the line: about 1.1 km from the last stop.
    const meters = metersOffRoute({ x: -62.39, y: 8.3 }, path)!;
    expect(meters).toBeGreaterThan(1_080);
    expect(meters).toBeLessThan(1_120);
  });

  it('uses the closest segment of a bent route', () => {
    const bent = [...path, { x: -62.4, y: 8.4 }];
    expect(metersOffRoute({ x: -62.4, y: 8.35 }, bent)).toBeLessThan(1);
  });

  it('has no answer without a line', () => {
    expect(metersOffRoute({ x: 0, y: 0 }, [{ x: 0, y: 0 }])).toBeNull();
    expect(metersOffRoute({ x: 0, y: 0 }, [])).toBeNull();
  });
});
