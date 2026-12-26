import { describe, expect, it } from 'vitest';
import { previewPoints } from './route-track-preview';

describe('previewPoints', () => {
  it('puts north up and east to the right, inside the box', () => {
    const [start, end] = previewPoints(
      [
        [8, -62],
        [9, -61],
      ],
      200,
      100,
    );
    expect(end!.x).toBeGreaterThan(start!.x);
    expect(end!.y).toBeLessThan(start!.y);
    for (const p of [start!, end!]) {
      expect(p.x).toBeGreaterThanOrEqual(0);
      expect(p.x).toBeLessThanOrEqual(200);
      expect(p.y).toBeGreaterThanOrEqual(0);
      expect(p.y).toBeLessThanOrEqual(100);
    }
  });

  it('keeps proportions and survives a single point or none', () => {
    expect(previewPoints([], 200, 100)).toEqual([]);
    expect(previewPoints([[8, -62]], 200, 100)).toHaveLength(1);
    // Due east: a flat line.
    const flat = previewPoints(
      [
        [8, -62],
        [8, -61],
      ],
      200,
      100,
    );
    expect(flat[0]!.y).toBe(flat[1]!.y);
  });
});
