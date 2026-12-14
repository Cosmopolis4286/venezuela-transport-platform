import { safeRouteId } from './route-id';

describe('safeRouteId', () => {
  it('accepts UUIDs and plain ids', () => {
    expect(safeRouteId('3f2b8c1e-5d4a-4e6f-9a0b-1c2d3e4f5a6b')).toBe(
      '3f2b8c1e-5d4a-4e6f-9a0b-1c2d3e4f5a6b',
    );
    expect(safeRouteId(['abc123'])).toBe('abc123');
  });

  it('rejects anything that could change the request path', () => {
    for (const bad of ['../me', 'a/b', 'a?x=1', 'a#b', '', 'x'.repeat(65), 'a b', '%2e%2e']) {
      expect(safeRouteId(bad)).toBeNull();
    }
    expect(safeRouteId(undefined)).toBeNull();
  });
});
