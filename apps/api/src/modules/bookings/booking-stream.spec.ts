import { describe, expect, it } from 'vitest';
import { concernsBooking, parseBookingEvent } from './booking-stream.js';

const mine = { bookingId: 'b1', tripId: 't1' };

describe('parseBookingEvent', () => {
  it('reads booking and trip notices, and drops anything else', () => {
    expect(parseBookingEvent('{"k":"booking","id":"b1","t":"t1"}')).toEqual({
      kind: 'booking',
      bookingId: 'b1',
      tripId: 't1',
    });
    expect(parseBookingEvent('{"k":"booking","id":"b1"}')).toEqual({
      kind: 'booking',
      bookingId: 'b1',
      tripId: null,
    });
    expect(parseBookingEvent('{"k":"trip","t":"t1"}')).toEqual({ kind: 'trip', tripId: 't1' });
    expect(parseBookingEvent('{"k":"trip"}')).toBeNull();
    expect(parseBookingEvent('nope')).toBeNull();
    expect(parseBookingEvent(undefined)).toBeNull();
  });
});

describe('concernsBooking', () => {
  it('only its own booking and its own trip, and any resync', () => {
    expect(concernsBooking({ kind: 'booking', bookingId: 'b1', tripId: null }, mine)).toBe(true);
    expect(concernsBooking({ kind: 'booking', bookingId: 'b2', tripId: 't1' }, mine)).toBe(false);
    expect(concernsBooking({ kind: 'trip', tripId: 't1' }, mine)).toBe(true);
    expect(concernsBooking({ kind: 'trip', tripId: 't2' }, mine)).toBe(false);
    expect(concernsBooking({ kind: 'resync' }, mine)).toBe(true);
  });
});
