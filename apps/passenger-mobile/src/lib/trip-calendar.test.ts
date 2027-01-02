import { tripCalendarEvent } from './trip-calendar';

const booking = {
  code: 'ABC123',
  route: { id: 'r', name: 'Caracas - Maracaibo' },
  from: { id: 'a', name: 'Terminal La Bandera', city: 'Caracas' },
  to: { id: 'b', name: 'Terminal de Maracaibo', city: 'Maracaibo' },
  trip: { departsAt: '2027-03-01T12:00:00.000Z', arrivesAt: '2027-03-01T20:00:00.000Z' },
} as unknown as Parameters<typeof tripCalendarEvent>[0];

describe('tripCalendarEvent', () => {
  it('spans departure to arrival with the stop as the place and two reminders', () => {
    const event = tripCalendarEvent(booking, 'Código ABC123');
    expect(event).toMatchObject({
      title: 'Caracas → Maracaibo',
      startDate: '2027-03-01T12:00:00.000Z',
      endDate: '2027-03-01T20:00:00.000Z',
      location: 'Terminal La Bandera, Caracas',
      notes: 'Código ABC123',
    });
    expect(event.alarms).toEqual([{ relativeOffset: -1440 }, { relativeOffset: -120 }]);
  });

  it('lasts one hour when the arrival is not after the departure', () => {
    const bad = {
      ...booking,
      trip: { departsAt: '2027-03-01T12:00:00.000Z', arrivesAt: '2027-03-01T12:00:00.000Z' },
    } as typeof booking;
    expect(tripCalendarEvent(bad, '').endDate).toBe('2027-03-01T13:00:00.000Z');
  });
});
