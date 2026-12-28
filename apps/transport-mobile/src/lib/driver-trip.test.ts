import type { DriverTrip } from '@vtp/shared-types';
import { tripDay, tripFill, tripHours, tripLoad, tripWhen } from './driver-trip';

const trip = {
  departsAt: '2026-10-29T20:00:00-04:00',
  arrivesAt: '2026-10-30T06:00:00-04:00',
  soldSeats: 10,
  heldSeats: 2,
  capacity: 30,
  vehicle: { id: 'v', plate: 'AB123CD', label: 'Unidad 12' },
} as DriverTrip;

describe('driver trip labels', () => {
  it('shows hours with the day offset', () => {
    expect(tripHours(trip)).toBe('20:00 → 06:00 (+1)');
    expect(tripHours({ ...trip, arrivesAt: '2026-10-29T23:00:00-04:00' })).toBe('20:00 → 23:00');
    expect(tripWhen(trip)).toBe('Jueves, 29 de octubre · 20:00 → 06:00 (+1)');
  });

  it('shows the day alone', () => {
    expect(tripDay(trip)).toBe('Jueves, 29 de octubre');
  });

  it('shows the vehicle and the occupied seats', () => {
    expect(tripLoad(trip)).toBe('Vehículo AB123CD · Unidad 12 · 12 de 30 puestos ocupados');
    expect(tripLoad({ ...trip, vehicle: null })).toBe(
      'Sin vehículo asignado · 12 de 30 puestos ocupados',
    );
  });

  it('says how many passengers a "sale cuando se llena" departure still needs', () => {
    const fill = (booked: number, missing: number) =>
      tripFill({ fillToDepart: { minPassengers: 4, booked, missing } });
    expect(tripFill({ fillToDepart: null })).toBeNull();
    expect(fill(1, 3)).toBe('Faltan 3 pasajeros pagados (mínimo 4) para que salga.');
    expect(fill(3, 1)).toBe('Falta 1 pasajero pagado (mínimo 4) para que salga.');
    expect(fill(4, 0)).toBe('Ya hay pasajeros suficientes (4 de 4): sale.');
  });
});

describe('driver trip texts in other languages', () => {
  it('follow the language asked for', () => {
    expect(tripDay(trip, 'en')).toBe('Thursday, October 29');
    expect(tripLoad({ ...trip, vehicle: null }, 'pt-BR')).toContain('Sem veículo atribuído');
    expect(tripFill({ fillToDepart: { minPassengers: 4, booked: 2, missing: 2 } }, 'en')).toBe(
      '2 paid passengers missing (minimum 4) for it to leave.',
    );
  });
});
