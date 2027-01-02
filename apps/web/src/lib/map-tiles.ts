/**
 * Where the map tiles come from (ADR-406). Without configuration it is the public OpenStreetMap
 * server, fine for a pilot but not for real traffic (its usage policy). A launch points
 * `NEXT_PUBLIC_MAP_TILE_URL` at a provider (MapTiler, Stadia, a self-hosted server…); the tiles are
 * OpenStreetMap data either way, so that credit is always shown.
 */
export const OSM_TILE_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';

const escapeHtml = (text: string) => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export interface TileConfig {
  url: string;
  maxZoom: number;
  attribution: string;
}

/** `url` must be https and carry `{z}`, `{x}` and `{y}`; anything else falls back to OpenStreetMap. */
export function tileConfig(
  url: string | undefined = process.env.NEXT_PUBLIC_MAP_TILE_URL,
  credit: string | undefined = process.env.NEXT_PUBLIC_MAP_TILE_CREDIT,
): TileConfig {
  const wanted = url?.trim() ?? '';
  const valid =
    /^https:\/\/[^\s"'<>]+$/.test(wanted) && ['{z}', '{x}', '{y}'].every((p) => wanted.includes(p));
  const osm = '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>';
  const provider = valid ? (credit?.trim() ?? '') : '';
  return {
    url: valid ? wanted : OSM_TILE_URL,
    maxZoom: 19,
    attribution: provider ? `${osm} · ${escapeHtml(provider)}` : osm,
  };
}
