import { describe, expect, it } from 'vitest';
import { inQuietHours } from './notifications.js';

describe('inQuietHours', () => {
  it('handles windows inside a day and across midnight', () => {
    const night = { startMinute: 22 * 60, endMinute: 6 * 60 };
    expect(inQuietHours(night, 23 * 60)).toBe(true);
    expect(inQuietHours(night, 3 * 60)).toBe(true);
    expect(inQuietHours(night, 6 * 60)).toBe(false);
    expect(inQuietHours(night, 12 * 60)).toBe(false);
    const nap = { startMinute: 13 * 60, endMinute: 15 * 60 };
    expect(inQuietHours(nap, 14 * 60)).toBe(true);
    expect(inQuietHours(nap, 15 * 60)).toBe(false);
    expect(inQuietHours({ startMinute: 60, endMinute: 60 }, 60)).toBe(false);
  });
});
