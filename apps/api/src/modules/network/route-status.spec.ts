import { describe, expect, it } from 'vitest';
import { routeStatusToday, type RouteStatusInput, type StatusSchedule } from './route-status.js';

// 2026-12-23 is a Wednesday (3). Venezuela is UTC-4: 14:00Z is 10:00 local.
const TODAY = '2026-12-23';
const NOW = new Date('2026-12-23T14:00:00Z');

const schedule = (over: Partial<StatusSchedule> = {}): StatusSchedule => ({
  id: 's1',
  departureTime: '12:00',
  daysOfWeek: [0, 1, 2, 3, 4, 5, 6],
  validFrom: '2026-01-01',
  validUntil: null,
  headwayMinutes: null,
  lastDepartureTime: null,
  ...over,
});

const input = (over: Partial<RouteStatusInput> = {}): RouteStatusInput => ({
  now: NOW,
  today: TODAY,
  notice: null,
  schedules: [schedule()],
  closedScheduleIds: new Set(),
  trips: [],
  ...over,
});

describe('routeStatusToday', () => {
  it('is upcoming with the next departure when one is left today', () => {
    expect(routeStatusToday(input())).toMatchObject({
      state: 'upcoming',
      nextDepartureAt: '2026-12-23T12:00:00-04:00',
      delayMinutes: 0,
      departuresToday: 1,
    });
  });

  it('is finished when today’s departures are over', () => {
    expect(
      routeStatusToday(input({ schedules: [schedule({ departureTime: '06:00' })] })),
    ).toMatchObject({
      state: 'finished',
      nextDepartureAt: null,
    });
  });

  it('says not today when no schedule runs on this weekday or date', () => {
    expect(routeStatusToday(input({ schedules: [schedule({ daysOfWeek: [1] })] })).state).toBe(
      'not_today',
    );
    expect(
      routeStatusToday(input({ schedules: [schedule({ validUntil: '2026-12-01' })] })).state,
    ).toBe('not_today');
  });

  it('says closed when today is a closed date for what would run', () => {
    expect(routeStatusToday(input({ closedScheduleIds: new Set(['s1']) })).state).toBe('closed');
  });

  it('the line’s notice wins over everything', () => {
    const notice = { reason: 'Puente caído', since: '2026-12-23T10:00:00Z' };
    expect(
      routeStatusToday(
        input({
          notice,
          trips: [
            {
              scheduleId: 's1',
              cancelled: false,
              delayMinutes: null,
              departed: true,
              arrived: false,
            },
          ],
        }),
      ).state,
    ).toBe('no_service');
  });

  it('is running while a car is on the way, and still reports the next departure', () => {
    const result = routeStatusToday(
      input({
        schedules: [
          schedule({ id: 's1', departureTime: '09:00' }),
          schedule({ id: 's2', departureTime: '15:00' }),
        ],
        trips: [
          {
            scheduleId: 's1',
            cancelled: false,
            delayMinutes: null,
            departed: true,
            arrived: false,
          },
        ],
      }),
    );
    expect(result).toMatchObject({
      state: 'running',
      carsOnTheWay: 1,
      nextDepartureAt: '2026-12-23T15:00:00-04:00',
    });
  });

  it('skips a cancelled departure and counts it', () => {
    const result = routeStatusToday(
      input({
        schedules: [
          schedule({ id: 's1', departureTime: '12:00' }),
          schedule({ id: 's2', departureTime: '16:00' }),
        ],
        trips: [
          {
            scheduleId: 's1',
            cancelled: true,
            delayMinutes: null,
            departed: false,
            arrived: false,
          },
        ],
      }),
    );
    expect(result).toMatchObject({
      state: 'upcoming',
      nextDepartureAt: '2026-12-23T16:00:00-04:00',
      cancelledToday: 1,
      departuresToday: 1,
    });
  });

  it('moves a late departure to its new time', () => {
    const result = routeStatusToday(
      input({
        trips: [
          { scheduleId: 's1', cancelled: false, delayMinutes: 45, departed: false, arrived: false },
        ],
      }),
    );
    expect(result).toMatchObject({
      nextDepartureAt: '2026-12-23T12:45:00-04:00',
      delayMinutes: 45,
    });
  });

  it('a frequency service offers the next unit of the day', () => {
    const result = routeStatusToday(
      input({
        schedules: [
          schedule({ departureTime: '06:00', headwayMinutes: 30, lastDepartureTime: '18:00' }),
        ],
      }),
    );
    expect(result).toMatchObject({
      state: 'upcoming',
      nextDepartureAt: '2026-12-23T10:00:00-04:00',
      departuresToday: 25,
    });
  });
});
