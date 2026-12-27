import { isClockTime, quickTimes, scheduleDays } from './depart-times';

describe('quick departure times', () => {
  it('offers now and the next hour, rounded to 5 minutes, Venezuelan clock', () => {
    // 09:02 in Venezuela.
    const times = quickTimes(Date.parse('2026-12-04T13:02:00Z'));
    expect(times.map((t) => t.value)).toEqual([
      '09:05',
      '09:15',
      '09:25',
      '09:35',
      '09:50',
      '10:05',
    ]);
    expect(times[0]!.label).toBe('Ya (09:05)');
  });

  it('never offers tomorrow', () => {
    // 23:40 in Venezuela.
    const times = quickTimes(Date.parse('2026-12-05T03:40:00Z'));
    expect(times.map((t) => t.value)).toEqual(['23:40', '23:50']);
  });
});

describe('schedule days', () => {
  it('lists today and the days ahead on the Venezuelan calendar', () => {
    // 21:00 in Venezuela on Wed 2026-12-30 is already Thu in UTC: the day must stay the 30th.
    const days = scheduleDays(Date.parse('2026-12-31T01:00:00Z'), 3);
    expect(days.map((d) => d.value)).toEqual([
      '2026-12-30',
      '2026-12-31',
      '2027-01-01',
      '2027-01-02',
    ]);
    expect(days.map((d) => d.label)).toEqual(['Hoy', 'Mañana', 'vie 1', 'sáb 2']);
  });

  it('accepts only real clock times', () => {
    expect(isClockTime('07:00')).toBe(true);
    expect(isClockTime('24:00')).toBe(false);
    expect(isClockTime('7:00')).toBe(false);
  });
});
