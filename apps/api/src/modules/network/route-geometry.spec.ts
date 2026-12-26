import { describe, expect, it } from 'vitest';
import {
  GeometryError,
  assertRouteTrack,
  parseRouteFile,
  simplifyTrack,
  trackLengthKm,
} from './route-geometry.js';

const gpx = (body: string) => `<?xml version="1.0"?><gpx version="1.1">${body}</gpx>`;

describe('parseRouteFile', () => {
  it('reads the track points of a GPX, in any attribute order', () => {
    const points = parseRouteFile(
      gpx(
        `<trk><trkseg><trkpt lat="8.1" lon="-62.6"><ele>10</ele></trkpt><trkpt lon='-62.7' lat='8.2'/></trkseg></trk>`,
      ),
    );
    expect(points).toEqual([
      [8.1, -62.6],
      [8.2, -62.7],
    ]);
  });

  it('falls back to a planned route when the GPX has no track', () => {
    expect(
      parseRouteFile(gpx(`<rte><rtept lat="8" lon="-62"/><rtept lat="8.5" lon="-62.1"/></rte>`)),
    ).toEqual([
      [8, -62],
      [8.5, -62.1],
    ]);
  });

  it('reads GeoJSON as longitude-latitude, from lines, features and collections', () => {
    const line = {
      type: 'LineString',
      coordinates: [
        [-62.6, 8.1],
        [-62.7, 8.2, 30],
      ],
    };
    expect(parseRouteFile(JSON.stringify(line))).toEqual([
      [8.1, -62.6],
      [8.2, -62.7],
    ]);
    const collection = {
      type: 'FeatureCollection',
      features: [
        { type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: [-62, 8] } },
        {
          type: 'Feature',
          geometry: {
            type: 'MultiLineString',
            coordinates: [
              [
                [-62, 8],
                [-62.1, 8.1],
              ],
              [[-62.2, 8.2]],
            ],
          },
        },
      ],
    };
    expect(parseRouteFile(JSON.stringify(collection))).toHaveLength(3);
  });

  it('refuses what is not a track', () => {
    expect(() => parseRouteFile('')).toThrow(GeometryError);
    expect(() => parseRouteFile('hello')).toThrow(/GPX or GeoJSON/);
    expect(() => parseRouteFile('{not json')).toThrow(/valid JSON/);
    expect(parseRouteFile('{"type":"Point","coordinates":[-62,8]}')).toEqual([]);
  });
});

describe('assertRouteTrack', () => {
  it('needs two points inside the country', () => {
    expect(() => assertRouteTrack([[8, -62]])).toThrow(/two points/);
    expect(() =>
      assertRouteTrack([
        [8, -62],
        [8.1, -62.1],
      ]),
    ).not.toThrow();
  });
  it('catches swapped latitude and longitude, and nonsense', () => {
    expect(() =>
      assertRouteTrack([
        [-62, 8],
        [-62.1, 8.1],
      ]),
    ).toThrow(/swapped/);
    expect(() =>
      assertRouteTrack([
        [8, -62],
        [Number.NaN, -62],
      ]),
    ).toThrow(GeometryError);
  });
});

describe('simplifyTrack', () => {
  // A straight line of 1000 points east: simplifies to its two ends.
  const straight = Array.from({ length: 1000 }, (_, i): [number, number] => [8, -62 + i * 0.0001]);

  it('keeps the ends and the corners, drops the points on the line', () => {
    const ends = [straight[0]!, straight.at(-1)!].map(([lat, lng]) => [
      lat,
      Math.round(lng * 1e5) / 1e5,
    ]);
    expect(simplifyTrack(straight)).toEqual(ends);
    const corner: [number, number][] = [
      [8, -62],
      [8, -61.99],
      [8.01, -61.99],
    ];
    expect(simplifyTrack(corner)).toHaveLength(3);
  });

  it('stays under the cap even for a wiggly track', () => {
    const wiggly = Array.from({ length: 5000 }, (_, i): [number, number] => [
      8 + i * 0.0001,
      -62 + Math.sin(i / 3) * 0.0008,
    ]);
    expect(simplifyTrack(wiggly, 200).length).toBeLessThanOrEqual(200);
  });

  it('drops repeated points', () => {
    expect(
      simplifyTrack([
        [8, -62],
        [8, -62],
        [8.1, -62],
      ]),
    ).toHaveLength(2);
  });
});

describe('trackLengthKm', () => {
  it('adds up the segments', () => {
    // One degree of latitude is about 111 km.
    expect(
      trackLengthKm([
        [8, -62],
        [9, -62],
      ]),
    ).toBeCloseTo(111.2, 0);
  });
});
