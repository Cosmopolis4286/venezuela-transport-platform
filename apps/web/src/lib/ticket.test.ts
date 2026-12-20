import { describe, expect, it } from 'vitest';
import { calendarHref, hoursText, maskDocument, ticketCalendar, whatsappHref } from './ticket';

describe('maskDocument', () => {
  it('keeps the type and the ends of the number', () => {
    expect(maskDocument('V', '12345678')).toBe('V-12••••78');
    expect(maskDocument('P', 'a1234567')).toBe('P-a1••••67');
  });
  it('hides less on short numbers and nothing on four digits or fewer', () => {
    expect(maskDocument('V', '1234567')).toBe('V-12•••67');
    expect(maskDocument('E', '12.345')).toBe('E-12•45');
    expect(maskDocument('V', '1234')).toBe('V-1234');
  });
});

describe('hoursText', () => {
  it('writes hours and minutes', () => {
    expect(hoursText(48)).toBe('48 h');
    expect(hoursText(1.5)).toBe('1.5 h');
    expect(hoursText(0.5)).toBe('30 min');
    expect(hoursText(0.25)).toBe('15 min');
  });
});

describe('ticketCalendar', () => {
  const ics = ticketCalendar({
    code: 'VTP-ABC123',
    from: 'Parada Casacoima',
    to: 'Terminal, San Félix',
    operator: 'Transporte Guayana',
    departsAt: '2026-12-20T05:00:00-04:00',
    endsAt: '2026-12-20T20:00:00-04:00',
    description: 'Reserva VTP-ABC123\nAsiento 1',
    now: new Date('2026-12-19T22:00:00Z'),
  });
  it('writes the departure in UTC and escapes text', () => {
    expect(ics).toContain('DTSTART:20261220T090000Z');
    expect(ics).toContain('DTEND:20261221T000000Z');
    expect(ics).toContain('Terminal\\, San Félix');
    expect(ics).toContain('Reserva VTP-ABC123\\nAsiento 1');
    expect(ics).toContain('TRIGGER:-PT60M');
    expect(ics.startsWith('BEGIN:VCALENDAR\r\n')).toBe(true);
  });
  it('builds links', () => {
    expect(calendarHref('a b')).toBe('data:text/calendar;charset=utf-8,a%20b');
    expect(whatsappHref('Hola VTP')).toBe('https://wa.me/?text=Hola%20VTP');
  });
});
