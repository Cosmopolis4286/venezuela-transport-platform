import { validate } from 'class-validator';
import { describe, expect, it } from 'vitest';
import { IsCalendarDate, isCalendarDate } from './is-calendar-date.js';

class Probe {
  @IsCalendarDate()
  day!: string;
}

describe('calendar dates', () => {
  it('accepts real days, including a leap day', () => {
    for (const day of ['2026-10-31', '2028-02-29', '2026-12-31', '2026-01-01']) {
      expect(isCalendarDate(day)).toBe(true);
    }
  });

  it('rejects days that do not exist and anything that is not a date', () => {
    for (const day of [
      '2026-13-45',
      '2026-02-30',
      '2027-02-29',
      '2026-00-10',
      '2026-04-31',
      '26-1-1',
    ]) {
      expect(isCalendarDate(day)).toBe(false);
    }
    for (const value of [undefined, null, 20261031, '', ' 2026-10-31', '2026-10-31T00:00']) {
      expect(isCalendarDate(value)).toBe(false);
    }
  });

  it('is a validator that names the field', async () => {
    const bad = Object.assign(new Probe(), { day: '2026-02-30' });
    const [error] = await validate(bad);
    expect(error?.property).toBe('day');
    expect(Object.values(error?.constraints ?? {})[0]).toMatch(/day must be a real date/);
    expect(await validate(Object.assign(new Probe(), { day: '2026-02-28' }))).toHaveLength(0);
  });
});
