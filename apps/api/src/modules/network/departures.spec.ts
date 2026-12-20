import { describe, expect, it } from 'vitest';
import {
  addDays,
  dayOfWeek,
  hasLeft,
  runShiftMs,
  isCalendarDate,
  occurrenceOnServiceDate,
  occurrencesOn,
  scheduleCapacity,
  todayInVenezuela,
} from './departures.js';

// 2026-10-19 is a Monday.
const daily = { daysOfWeek: [0, 1, 2, 3, 4, 5, 6], validFrom: '2026-01-01', validUntil: null };

describe('occurrencesOn', () => {
  it('returns the departure from the origin with arrival and duration', () => {
    expect(occurrencesOn('2026-10-19', { ...daily, departureTime: '08:30:00' }, 0, 510)).toEqual([
      {
        serviceDate: '2026-10-19',
        departsAt: '2026-10-19T08:30:00-04:00',
        arrivesAt: '2026-10-19T17:00:00-04:00',
        durationMinutes: 510,
        lastDepartsAt: null,
        lastArrivesAt: null,
      },
    ]);
  });

  it('rolls overnight arrivals into the next day', () => {
    const [trip] = occurrencesOn('2026-10-19', { ...daily, departureTime: '21:00' }, 0, 600);
    expect(trip?.arrivesAt).toBe('2026-10-20T07:00:00-04:00');
  });

  it('finds the previous evening service for an intermediate stop after midnight', () => {
    // Leaves the origin Sunday 22:00, reaches the stop 3 h later: Monday 01:00.
    const sundayOnly = { ...daily, daysOfWeek: [0], departureTime: '22:00' };
    expect(occurrencesOn('2026-10-19', sundayOnly, 180, 420)).toEqual([
      {
        serviceDate: '2026-10-18',
        departsAt: '2026-10-19T01:00:00-04:00',
        arrivesAt: '2026-10-19T05:00:00-04:00',
        durationMinutes: 240,
        lastDepartsAt: null,
        lastArrivesAt: null,
      },
    ]);
    // On Sunday itself that service is not at the stop yet.
    expect(occurrencesOn('2026-10-18', sundayOnly, 180, 420)).toEqual([]);
  });

  it('respects days of the week and the validity window', () => {
    const weekdays = { ...daily, daysOfWeek: [1, 2, 3, 4, 5], departureTime: '06:00' };
    expect(occurrencesOn('2026-10-18', weekdays, 0, 60)).toEqual([]); // Sunday
    expect(occurrencesOn('2026-10-19', weekdays, 0, 60)).toHaveLength(1);
    const window = { ...weekdays, validFrom: '2026-10-20', validUntil: '2026-10-21' };
    expect(occurrencesOn('2026-10-19', window, 0, 60)).toEqual([]);
    expect(occurrencesOn('2026-10-21', window, 0, 60)).toHaveLength(1);
    expect(occurrencesOn('2026-10-22', window, 0, 60)).toEqual([]);
  });
});

describe('frequency service', () => {
  it('gives the first and last unit at the stops and the capacity of the day', () => {
    const everyQuarter = {
      ...daily,
      departureTime: '05:00:00',
      headwayMinutes: 15,
      lastDepartureTime: '20:00:00',
    };
    expect(occurrencesOn('2026-10-19', everyQuarter, 10, 40)).toEqual([
      {
        serviceDate: '2026-10-19',
        departsAt: '2026-10-19T05:10:00-04:00',
        arrivesAt: '2026-10-19T05:40:00-04:00',
        lastDepartsAt: '2026-10-19T20:10:00-04:00',
        lastArrivesAt: '2026-10-19T20:40:00-04:00',
        durationMinutes: 30,
      },
    ]);
    expect(scheduleCapacity({ ...everyQuarter, seats: 30 })).toBe(30 * 61);
    expect(scheduleCapacity({ ...daily, departureTime: '08:00', seats: 42 })).toBe(42);
  });
});

describe('occurrenceOnServiceDate', () => {
  it('matches the boarding-date search for the same trip', () => {
    const sundayNight = { ...daily, daysOfWeek: [0], departureTime: '22:00' };
    expect(occurrenceOnServiceDate('2026-10-18', sundayNight, 180, 420)).toEqual(
      occurrencesOn('2026-10-19', sundayNight, 180, 420)[0],
    );
    expect(occurrenceOnServiceDate('2026-10-19', sundayNight, 180, 420)).toBeNull();
  });
});

describe('calendar helpers', () => {
  it('adds days across months and years', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
    expect(dayOfWeek('2026-10-19')).toBe(1);
    expect(isCalendarDate('2028-02-29')).toBe(true);
    expect(isCalendarDate('2026-02-30')).toBe(false);
    expect(isCalendarDate('2026-1-01')).toBe(false);
  });

  it('uses Venezuelan time for today', () => {
    expect(todayInVenezuela(new Date('2026-10-20T03:59:00Z'))).toBe('2026-10-19');
    expect(todayInVenezuela(new Date('2026-10-20T04:00:00Z'))).toBe('2026-10-20');
  });
});

describe('hasLeft', () => {
  const at = (time: string) => `2026-12-19T${time}:00-04:00`;
  const noon = Date.parse(at('12:00'));
  it('is true once a single departure time has passed, false before', () => {
    expect(hasLeft({ departsAt: at('05:00'), lastDepartsAt: null }, noon)).toBe(true);
    expect(hasLeft({ departsAt: at('12:00'), lastDepartsAt: null }, noon)).toBe(true);
    expect(hasLeft({ departsAt: at('12:01'), lastDepartsAt: null }, noon)).toBe(false);
  });
  it('waits for the last unit on a frequency service', () => {
    expect(hasLeft({ departsAt: at('05:00'), lastDepartsAt: at('20:00') }, noon)).toBe(false);
    expect(
      hasLeft({ departsAt: at('05:00'), lastDepartsAt: at('20:00') }, Date.parse(at('21:30'))),
    ).toBe(true);
  });
});

describe('real run of a departure (ADR-184)', () => {
  const at = (time: string) => `2026-12-19T${time}:00-04:00`;
  const date = (time: string) => new Date(at(time));
  it('keeps a delayed departure on sale until its real time', () => {
    const shift = runShiftMs({ departsAt: date('10:00'), departedAt: null, delayMinutes: 150 });
    expect(shift).toBe(150 * 60_000);
    const noon = Date.parse(at('12:00'));
    expect(hasLeft({ departsAt: at('10:00'), lastDepartsAt: null }, noon)).toBe(true);
    expect(hasLeft({ departsAt: at('10:00'), lastDepartsAt: null }, noon, shift)).toBe(false);
    expect(
      hasLeft({ departsAt: at('10:00'), lastDepartsAt: null }, Date.parse(at('12:31')), shift),
    ).toBe(true);
  });
  it('moves every stop by how early or late the vehicle really left', () => {
    const early = runShiftMs({
      departsAt: date('10:00'),
      departedAt: date('09:30'),
      delayMinutes: null,
    });
    expect(early).toBe(-30 * 60_000);
    // A stop one hour after the origin (scheduled 11:00) is passed at 10:30 if it left 30 min early.
    expect(
      hasLeft({ departsAt: at('11:00'), lastDepartsAt: null }, Date.parse(at('10:29')), early),
    ).toBe(false);
    expect(
      hasLeft({ departsAt: at('11:00'), lastDepartsAt: null }, Date.parse(at('10:30')), early),
    ).toBe(true);
  });
  it('ignores the real departure of a frequency day, but not an announced delay', () => {
    const trip = { departsAt: date('10:00'), departedAt: date('09:00'), delayMinutes: null };
    expect(runShiftMs(trip, true)).toBe(0);
    expect(runShiftMs({ ...trip, delayMinutes: 30 }, true)).toBe(30 * 60_000);
  });
});
