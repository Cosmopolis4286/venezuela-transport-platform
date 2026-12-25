import { describe, expect, it } from 'vitest';
import {
  SCAN_REPEAT_MS,
  isRepeatScan,
  requestFromPin,
  requestFromScan,
  requestFromTyped,
} from './ticket-scan';

const ID = '6f1c2d3e-4a5b-4c6d-8e7f-0a1b2c3d4e5f';

describe('ticket scan', () => {
  it('ignores the same code while the camera keeps seeing it', () => {
    const last = { data: 'a', at: 1000 };
    expect(isRepeatScan(last, 'a', 1000 + SCAN_REPEAT_MS - 1)).toBe(true);
    expect(isRepeatScan(last, 'a', 1000 + SCAN_REPEAT_MS)).toBe(false);
    expect(isRepeatScan(last, 'b', 1001)).toBe(false);
    expect(isRepeatScan(null, 'a', 1)).toBe(false);
  });

  it('only sends codes that are tickets of ours', () => {
    expect(requestFromScan(` VTP1.${ID} `)).toEqual({ qr: `VTP1.${ID}` });
    expect(requestFromScan('https://example.com')).toBeNull();
    expect(requestFromScan('VTPS1.abc')).toBeNull();
    expect(requestFromScan('VTP1.nope')).toBeNull();
  });

  it('checks the booking code and seat typed by hand', () => {
    expect(requestFromTyped('vtp-7k3qxa', ' 12 ')).toEqual({
      request: { bookingCode: 'vtp-7k3qxa', seatNumber: '12' },
    });
    expect(requestFromTyped('7K3QXA', '4')).toHaveProperty('request');
    expect(requestFromTyped('7K3Q', '12')).toHaveProperty('error');
    expect(requestFromTyped('7K3QXA', '')).toHaveProperty('error');
    expect(requestFromTyped('7K3QXA', 'abc')).toHaveProperty('error');
  });

  it('checks the PIN and the departure', () => {
    expect(requestFromPin('t1', '48 21')).toEqual({ request: { tripId: 't1', pin: '4821' } });
    expect(requestFromPin('', '4821')).toHaveProperty('error');
    expect(requestFromPin('t1', '48')).toHaveProperty('error');
  });
});
