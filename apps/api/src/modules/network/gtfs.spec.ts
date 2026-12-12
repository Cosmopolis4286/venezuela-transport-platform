import { describe, expect, it } from 'vitest';
import { buildGtfs, type GtfsRoute, type GtfsSchedule } from './gtfs.js';
import { zip } from './zip.js';

const stops = [
  { id: 's1', name: 'Terminal "Centro"', lat: 8.35, lon: -62.64 },
  { id: 's2', name: 'El Triunfo', lat: 8.4, lon: -62.7 },
];
const route: GtfsRoute = {
  id: 'r1',
  agencyId: 'a1',
  name: 'El Triunfo → Centro',
  mode: 'car',
  stops: [
    { stopId: 's2', minutesFromOrigin: 0 },
    { stopId: 's1', minutesFromOrigin: 25 },
  ],
};
const schedule: GtfsSchedule = {
  id: 'h1',
  routeId: 'r1',
  departureTime: '23:50:00',
  daysOfWeek: [1, 2],
  validFrom: '2026-12-01',
  validUntil: null,
  headwayMinutes: null,
  lastDepartureTime: null,
};
const build = (over: Partial<Parameters<typeof buildGtfs>[0]> = {}) =>
  buildGtfs({
    agencies: [{ id: 'a1', name: 'Línea, Casacoima' }],
    stops,
    routes: [route],
    schedules: [schedule],
    webUrl: 'https://vtp.example',
    today: '2026-12-08',
    ...over,
  });

describe('buildGtfs', () => {
  it('writes the stops, the calendar and times that pass midnight', () => {
    const files = build();
    expect(files['agency.txt']).toContain('"Línea, Casacoima"');
    expect(files['stops.txt']).toContain('"Terminal ""Centro"""');
    expect(files['calendar.txt']).toContain('h1,0,1,1,0,0,0,0,20261201,20271208');
    expect(files['stop_times.txt']).toContain('h1,23:50:00,23:50:00,s2,1');
    expect(files['stop_times.txt']).toContain('h1,24:15:00,24:15:00,s1,2');
    expect(files['routes.txt']).toContain('r1,a1,,El Triunfo → Centro,1501');
    expect(files['frequencies.txt']).toBeUndefined();
  });

  it('describes frequency service', () => {
    const files = build({
      schedules: [{ ...schedule, headwayMinutes: 20, lastDepartureTime: '18:00:00' }],
    });
    expect(files['frequencies.txt']).toContain('h1,23:50:00,18:01:00,1200,0');
  });

  it('lists the closed days as removed service', () => {
    const files = build({
      schedules: [{ ...schedule, closedDates: ['2026-12-25', '2027-01-01'] }],
    });
    expect(files['calendar_dates.txt']).toContain('h1,20261225,2');
    expect(files['calendar_dates.txt']).toContain('h1,20270101,2');
    expect(build()['calendar_dates.txt']).toBeUndefined();
  });

  it('leaves out routes with a stop that has no coordinates', () => {
    const files = build({ stops: [stops[0]!] });
    expect(files['routes.txt']).not.toContain('r1');
    expect(files['trips.txt']).not.toContain('h1');
  });
});

describe('zip', () => {
  it('writes a readable archive', () => {
    const archive = zip({ 'a.txt': 'hola', 'b.txt': 'mundo' });
    expect(archive.readUInt32LE(0)).toBe(0x04034b50);
    expect(archive.readUInt32LE(archive.length - 22)).toBe(0x06054b50);
    expect(archive.readUInt16LE(archive.length - 22 + 10)).toBe(2);
    expect(archive.includes(Buffer.from('mundo'))).toBe(true);
  });
});
