import type { Booking } from '@vtp/shared-types';
import { describe, expect, it } from 'vitest';
import { bookingCalendar, countdown, shareText } from './trip-share';

const booking = {
  id: 'b1',
  code: 'VTP-ABC123',
  trip: { departsAt: '2026-12-24T06:00:00-04:00', arrivesAt: '2026-12-24T09:30:00-04:00' },
  operator: { tradeName: 'Expresos, C.A.', legalName: 'Expresos' },
  from: { name: 'Terminal La Bandera' },
  to: { name: 'Terminal de Maracay' },
  passengers: [{ seatNumber: '4' }, { seatNumber: '5' }],
} as unknown as Booking;

describe('bookingCalendar', () => {
  it('writes a UTC event with a reminder and escaped text', () => {
    const ics = bookingCalendar(booking, new Date('2026-12-23T12:00:00Z'));
    expect(ics).toContain('DTSTART:20261224T100000Z');
    expect(ics).toContain('DTEND:20261224T133000Z');
    expect(ics).toContain('UID:booking-b1@vtp');
    expect(ics).toContain('TRIGGER:-PT2H');
    expect(ics).toContain('Expresos\\, C.A.');
    expect(ics).toContain('puestos 4\\, 5');
    expect(ics.endsWith('END:VCALENDAR\r\n')).toBe(true);
    for (const line of ics.split('\r\n')) expect(line.length).toBeLessThanOrEqual(75);
  });
});

describe('shareText', () => {
  it('says where and when, without the code', () => {
    const text = shareText(booking);
    expect(text).toContain('Terminal La Bandera');
    expect(text).toContain('06:00');
    expect(text).not.toContain('VTP-ABC123');
  });
});

describe('countdown', () => {
  it('speaks in minutes, hours and days, and stops after departure', () => {
    expect(countdown(-30)).toBeNull();
    expect(countdown(0)).toBe('Sale ahora');
    expect(countdown(12)).toBe('Sale en 12 min');
    expect(countdown(200)).toBe('Sale en 3 h 20 min');
    expect(countdown(120)).toBe('Sale en 2 h');
    expect(countdown(60 * 24)).toBe('Sale en 1 día');
    expect(countdown(60 * 24 * 3 + 5)).toBe('Sale en 3 días');
  });
});
