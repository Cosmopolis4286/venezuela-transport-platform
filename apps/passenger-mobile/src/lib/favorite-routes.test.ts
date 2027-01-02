import {
  MAX_FAVORITE_ROUTES,
  isFavorite,
  parseFavoriteRoutes,
  toggleFavorite,
  withoutFavorites,
} from './favorite-routes';

const stop = (id: string) => ({ id, name: `Parada ${id}`, city: `Ciudad ${id}` }) as never;
const route = (a: string, b: string) => ({ from: stop(a), to: stop(b) });

describe('favorite routes', () => {
  it('stars a route first and removes it when toggled again', () => {
    const one = toggleFavorite([], route('a', 'b'));
    const two = toggleFavorite(one, route('c', 'd'));
    expect(two.map((r) => r.from.id)).toEqual(['c', 'a']);
    expect(isFavorite(two, route('a', 'b'))).toBe(true);
    expect(toggleFavorite(two, route('a', 'b')).map((r) => r.from.id)).toEqual(['c']);
  });

  it('a route is not the same in the opposite direction', () => {
    expect(isFavorite([route('a', 'b')], route('b', 'a'))).toBe(false);
  });

  it('keeps at most the limit, dropping the oldest star', () => {
    let list: ReturnType<typeof toggleFavorite> = [];
    for (let i = 0; i < MAX_FAVORITE_ROUTES + 2; i += 1) {
      list = toggleFavorite(list, route(`f${i}`, `t${i}`));
    }
    expect(list).toHaveLength(MAX_FAVORITE_ROUTES);
    expect(list[0]!.from.id).toBe(`f${MAX_FAVORITE_ROUTES + 1}`);
  });

  it('hides from the recent list what is already starred', () => {
    const recent = [route('a', 'b'), route('c', 'd')];
    expect(withoutFavorites(recent, [route('a', 'b')]).map((r) => r.from.id)).toEqual(['c']);
  });

  it('ignores a file that is not a list of routes', () => {
    expect(parseFavoriteRoutes(null)).toEqual([]);
    expect(parseFavoriteRoutes('no json')).toEqual([]);
    expect(parseFavoriteRoutes('{"a":1}')).toEqual([]);
    expect(parseFavoriteRoutes(JSON.stringify([route('a', 'b'), { from: 1 }]))).toHaveLength(1);
  });
});
