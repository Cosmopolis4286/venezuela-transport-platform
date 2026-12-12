import { describe, expect, it } from 'vitest';
import { guestBursts, type GuestCreation } from './guest-bursts.js';

const make = (ip: string, n: number): GuestCreation[] =>
  Array.from({ length: n }, (_, i) => ({
    ip,
    userId: `${ip}-${i}`,
    at: new Date(2026, 11, 8, 10, i),
  }));

describe('guestBursts', () => {
  it('flags only the addresses at or over the threshold, busiest first', () => {
    const found = guestBursts(
      [...make('1.1.1.1', 3), ...make('2.2.2.2', 5), ...make('3.3.3.3', 4)],
      4,
    );
    expect(found.map((b) => [b.ip, b.guests])).toEqual([
      ['2.2.2.2', 5],
      ['3.3.3.3', 4],
    ]);
    expect(found[0]!.recentGuestIds).toEqual([
      '2.2.2.2-4',
      '2.2.2.2-3',
      '2.2.2.2-2',
      '2.2.2.2-1',
      '2.2.2.2-0',
    ]);
    expect(found[0]!.firstAt < found[0]!.lastAt).toBe(true);
  });

  it('is empty when nobody crosses it', () => {
    expect(guestBursts(make('1.1.1.1', 29))).toEqual([]);
  });
});
