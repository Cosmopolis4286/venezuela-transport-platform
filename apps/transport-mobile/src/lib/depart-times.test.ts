import { quickTimes } from './depart-times';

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
