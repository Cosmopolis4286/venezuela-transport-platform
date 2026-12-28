import { bookingPath, shareMessage, type ShareableDeparture } from './share-departure';

const trip: ShareableDeparture = {
  scheduleId: 's1',
  serviceDate: '2026-12-31',
  departsAt: '2026-12-31T07:00:00-04:00',
  capacity: 4,
  soldSeats: 1,
  heldSeats: 1,
  from: { id: 'a', city: 'Casacoima' },
  to: { id: 'b', city: 'Maturín' },
};

describe('share departure', () => {
  it('links the public booking page of that departure', () => {
    expect(bookingPath(trip)).toBe('/reservar?scheduleId=s1&date=2026-12-31&from=a&to=b');
  });

  it('says where, when, the free seats and the link', () => {
    const text = shareMessage(trip, 'https://vtp.example/es/reservar?x=1');
    expect(text).toContain('Casacoima a Maturín');
    expect(text).toContain('7:00');
    expect(text).toContain('Quedan 2 puestos.');
    expect(text).toContain('Reserva aquí: https://vtp.example/es/reservar?x=1');
  });

  it('says so when the car is full', () => {
    expect(shareMessage({ ...trip, soldSeats: 3 }, 'https://x')).toContain('No quedan puestos.');
    expect(shareMessage({ ...trip, soldSeats: 2, heldSeats: 1 }, 'https://x')).toContain(
      'Queda 1 puesto.',
    );
  });
});

describe('shareMessage in other languages', () => {
  const trip = {
    scheduleId: 's',
    serviceDate: '2026-10-29',
    departsAt: '2026-10-29T07:00:00-04:00',
    capacity: 4,
    soldSeats: 3,
    heldSeats: 0,
    from: { id: 'a', city: 'San Félix' },
    to: { id: 'b', city: 'Tucupita' },
  };
  it('follows the language asked for', () => {
    expect(shareMessage(trip, 'https://x/y', 'en').split('\n')).toEqual([
      'I am leaving San Félix for Tucupita.',
      'Thursday, October 29 at 07:00.',
      '1 seat left.',
      'Book here: https://x/y',
    ]);
  });
});
