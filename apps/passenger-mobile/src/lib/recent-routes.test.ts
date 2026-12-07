import type { StopSummary } from '@vtp/shared-types';
import { MAX_RECENT_ROUTES, parseRecentRoutes, rememberRoute } from './recent-routes';

const stop = (id: string): StopSummary =>
  ({ id, name: `Parada ${id}`, city: `Ciudad ${id}` }) as StopSummary;
const route = (a: string, b: string) => ({ from: stop(a), to: stop(b) });

describe('recent routes', () => {
  it('puts the latest first and does not repeat a route', () => {
    const list = rememberRoute(rememberRoute([], route('a', 'b')), route('c', 'd'));
    expect(rememberRoute(list, route('a', 'b')).map((r) => r.from.id)).toEqual(['a', 'c']);
  });

  it('treats the opposite direction as another route', () => {
    expect(rememberRoute([route('a', 'b')], route('b', 'a'))).toHaveLength(2);
  });

  it('keeps only the most recent ones', () => {
    let list: ReturnType<typeof rememberRoute> = [];
    for (let i = 0; i < 7; i++) list = rememberRoute(list, route(`f${i}`, `t${i}`));
    expect(list).toHaveLength(MAX_RECENT_ROUTES);
    expect(list[0]!.from.id).toBe('f6');
  });

  it('ignores a file that is damaged or has another shape', () => {
    expect(parseRecentRoutes(null)).toEqual([]);
    expect(parseRecentRoutes('{oops')).toEqual([]);
    expect(parseRecentRoutes('{"a":1}')).toEqual([]);
    expect(parseRecentRoutes(JSON.stringify([{ from: {}, to: {} }, route('a', 'b')]))).toEqual([
      route('a', 'b'),
    ]);
  });
});
