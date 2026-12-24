import { describe, expect, it } from 'vitest';
import type { TripManifest, TripSummary } from '@vtp/shared-types';
import {
  departureWhen,
  filterPassengers,
  isFull,
  minutesUntilDeparture,
  missingAssignment,
  normalizeSearch,
  seatsFree,
  shiftDate,
  tripState,
} from './trips';

const open = { departedAt: null, arrivedAt: null, cancellation: null };
const car = { id: 'v', plate: 'AB123CD', label: null } as TripSummary['vehicle'];
const driver = { userId: 'd', firstName: 'Ana', lastName: 'Pérez' } as TripSummary['driver'];

describe('tripState', () => {
  it('goes from upcoming to en route to arrived, and a cancellation wins over all', () => {
    expect(tripState(open)).toBe('upcoming');
    expect(tripState({ ...open, departedAt: '2026-12-24T14:00:00Z' })).toBe('enroute');
    expect(
      tripState({ ...open, departedAt: '2026-12-24T14:00:00Z', arrivedAt: '2026-12-24T18:00:00Z' }),
    ).toBe('arrived');
    expect(
      tripState({
        ...open,
        departedAt: '2026-12-24T14:00:00Z',
        cancellation: { reason: 'x', at: 'y' },
      }),
    ).toBe('cancelled');
  });
});

describe('missingAssignment', () => {
  it('names what an upcoming departure still lacks', () => {
    expect(missingAssignment({ ...open, vehicle: null, driver: null })).toEqual([
      'vehicle',
      'driver',
    ]);
    expect(missingAssignment({ ...open, vehicle: car, driver: null })).toEqual(['driver']);
    expect(missingAssignment({ ...open, vehicle: null, driver })).toEqual(['vehicle']);
    expect(missingAssignment({ ...open, vehicle: car, driver })).toEqual([]);
  });

  it('asks nothing of a departure that left or was cancelled', () => {
    expect(
      missingAssignment({
        ...open,
        departedAt: '2026-12-24T14:00:00Z',
        vehicle: null,
        driver: null,
      }),
    ).toEqual([]);
    expect(
      missingAssignment({
        ...open,
        cancellation: { reason: 'x', at: 'y' },
        vehicle: null,
        driver: null,
      }),
    ).toEqual([]);
  });
});

describe('seats', () => {
  it('counts the free ones and says when none is left', () => {
    expect(seatsFree({ capacity: 12, soldSeats: 8, heldSeats: 1 })).toBe(3);
    expect(isFull({ capacity: 12, soldSeats: 10, heldSeats: 2 })).toBe(true);
    expect(isFull({ capacity: 12, soldSeats: 10, heldSeats: 1 })).toBe(false);
    expect(isFull({ capacity: 0, soldSeats: 0, heldSeats: 0 })).toBe(false);
  });
});

describe('shiftDate', () => {
  it('moves across months and years', () => {
    expect(shiftDate('2026-12-24', 1)).toBe('2026-12-25');
    expect(shiftDate('2026-12-31', 1)).toBe('2027-01-01');
    expect(shiftDate('2026-03-01', -1)).toBe('2026-02-28');
  });
});

describe('minutesUntilDeparture and departureWhen', () => {
  // 18:00 UTC is 14:00 in Venezuela (UTC−4).
  const now = new Date('2026-12-24T18:00:00Z');
  const trip = (departureTime: string) => ({ serviceDate: '2026-12-24', departureTime });

  it('counts from the Venezuelan hour of the departure', () => {
    expect(minutesUntilDeparture(trip('14:35:00'), now)).toBe(35);
    expect(minutesUntilDeparture(trip('16:10'), now)).toBe(130);
    expect(minutesUntilDeparture(trip('13:48:00'), now)).toBe(-12);
  });

  it('says it in words people use', () => {
    expect(departureWhen(35)).toBe('Sale en 35 min');
    expect(departureWhen(130)).toBe('Sale en 2 h 10 min');
    expect(departureWhen(120)).toBe('Sale en 2 h');
    expect(departureWhen(0)).toBe('Sale ahora');
    expect(departureWhen(-12)).toBe('Debía salir hace 12 min');
    expect(departureWhen(-75)).toBe('Debía salir hace 1 h 15 min');
  });
});

describe('filterPassengers', () => {
  const p = (
    seatNumber: string,
    firstName: string,
    lastName: string,
    extra: Partial<TripManifest['passengers'][number]> = {},
  ) =>
    ({
      seatNumber,
      firstName,
      lastName,
      documentType: 'V',
      documentNumber: `1${seatNumber.padStart(7, '0')}`,
      bookingCode: `VTP-${seatNumber}`,
      bookingStatus: 'confirmed',
      boardedAt: null,
      pickup: null,
      minor: false,
      minorAuthorized: false,
      ...extra,
    }) as TripManifest['passengers'][number];

  const list = [
    p('10', 'José', 'Núñez', { boardedAt: '2026-12-24T18:00:00Z' }),
    p('2', 'María', 'Gómez'),
    p('3', 'Luis', 'Rojas', { bookingStatus: 'held' }),
    p('1', 'Ana', 'Pérez', {
      pickup: { reference: 'Casa azul frente a la plaza', latitude: null, longitude: null },
    }),
  ];

  it('orders by seat as numbers, not as text', () => {
    expect(filterPassengers(list, {}).map((x) => x.seatNumber)).toEqual(['1', '2', '3', '10']);
  });

  it('finds by name without caring for accents or case, and by several words', () => {
    expect(filterPassengers(list, { q: 'jose nunez' }).map((x) => x.seatNumber)).toEqual(['10']);
    expect(filterPassengers(list, { q: 'MARÍA' }).map((x) => x.seatNumber)).toEqual(['2']);
    expect(filterPassengers(list, { q: 'maria perez' })).toEqual([]);
  });

  it('finds by booking code, document, seat and pickup place', () => {
    expect(filterPassengers(list, { q: 'vtp-2' }).map((x) => x.seatNumber)).toEqual(['2']);
    expect(filterPassengers(list, { q: 'V-10000001' }).map((x) => x.seatNumber)).toEqual(['1']);
    expect(filterPassengers(list, { q: 'plaza' }).map((x) => x.seatNumber)).toEqual(['1']);
  });

  it('keeps only who still has to board, or who already did', () => {
    expect(filterPassengers(list, { show: 'pending' }).map((x) => x.seatNumber)).toEqual([
      '1',
      '2',
    ]);
    // A held booking is unpaid: it has no ticket to scan, so it is not waiting to board.
    expect(filterPassengers(list, { show: 'pending' }).map((x) => x.seatNumber)).not.toContain('3');
    expect(filterPassengers(list, { show: 'boarded' }).map((x) => x.seatNumber)).toEqual(['10']);
  });
});

describe('normalizeSearch', () => {
  it('drops accents, case and edge spaces', () => {
    expect(normalizeSearch('  Ñandú Pérez ')).toBe('nandu perez');
  });
});
