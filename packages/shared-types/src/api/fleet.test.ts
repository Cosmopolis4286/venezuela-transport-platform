import { describe, expect, it } from 'vitest';
import {
  SEAT_LAYOUT_PRESETS,
  bodyForCapacity,
  effectiveBody,
  effectiveDriver,
  layoutProblem,
  normalizePlate,
  plateProblem,
  presetLayout,
  renumberSeats,
  seatMapForCapacity,
  vehicleDocumentStatus,
  vehicleName,
  worstDocumentStatus,
} from './fleet.js';
import { roleHasPermission } from './organizations.js';

describe('seat layouts', () => {
  it('builds valid presets with the advertised capacity', () => {
    const capacity = Object.fromEntries(
      SEAT_LAYOUT_PRESETS.map((preset) => {
        const layout = presetLayout(preset);
        expect(layoutProblem(layout)).toBeNull();
        return [preset, layout.seats.length];
      }),
    );
    expect(capacity).toEqual({
      car_4: 4,
      suv_6: 6,
      van_15: 15,
      coach_2_2: 44,
      sleeper_2_1: 30,
      double_decker: 60,
    });
    // The coach leaves column 2 as the aisle.
    expect(presetLayout('coach_2_2').seats.some((s) => s.column === 2)).toBe(false);
  });

  it('draws a car with the driver and one passenger in front and a bench of three behind', () => {
    const car = presetLayout('car_4');
    expect(car).toMatchObject({ body: 'car', driver: { row: 0, column: 0 }, rows: 2, columns: 3 });
    expect(car.seats.filter((s) => s.row === 0).map((s) => s.column)).toEqual([2]);
    expect(car.seats.filter((s) => s.row === 1).map((s) => s.column)).toEqual([0, 1, 2]);
    // The driver is not a seat: it is not sold.
    expect(car.seats.some((s) => s.row === 0 && s.column === 0)).toBe(false);
  });

  it('makes a van with two passengers beside the driver, rows of 2 + 1 and a bench of four', () => {
    const van = presetLayout('van_15');
    expect(van.body).toBe('van');
    expect(van.seats.filter((s) => s.row === 0).map((s) => s.column)).toEqual([1, 2]);
    expect(van.seats.filter((s) => s.row === van.rows - 1).map((s) => s.column)).toEqual([
      0, 1, 2, 3,
    ]);
    expect(van.seats.filter((s) => s.row === 1).map((s) => s.column)).toEqual([0, 1, 3]);
  });

  it('builds a valid map for any seat count and keeps the count', () => {
    for (let capacity = 1; capacity <= 60; capacity++) {
      const map = seatMapForCapacity(capacity);
      expect(map.seats).toHaveLength(capacity);
      expect(new Set(map.seats.map((s) => `${s.row}:${s.column}`)).size).toBe(capacity);
      if (map.rows <= 20) expect(layoutProblem({ ...map })).toBeNull();
    }
    expect(bodyForCapacity(4)).toBe('car');
    expect(bodyForCapacity(6)).toBe('suv');
    expect(bodyForCapacity(15)).toBe('van');
    expect(bodyForCapacity(44)).toBe('bus');
    expect(seatMapForCapacity(5, 'car').seats).toHaveLength(5);
  });

  it('guesses the shape and the driver of maps made before shapes existed', () => {
    const oldCar = {
      seats: [
        { number: '1', deck: 0, row: 0, column: 2 },
        { number: '2', deck: 0, row: 1, column: 0 },
        { number: '3', deck: 0, row: 1, column: 1 },
        { number: '4', deck: 0, row: 1, column: 2 },
      ],
    };
    expect(effectiveBody(oldCar)).toBe('car');
    expect(effectiveDriver(oldCar)).toEqual({ row: 0, column: 0 });
    const coach = presetLayout('coach_2_2');
    expect(effectiveDriver(coach)).toBeNull();
    // A map that says it has no driver cell keeps it that way.
    expect(effectiveDriver({ ...oldCar, body: 'car', driver: null })).toBeNull();
    expect(
      effectiveDriver({ ...oldCar, seats: [{ number: '1', deck: 0, row: 0, column: 0 }] }),
    ).toBeNull();
  });

  it('checks the shape and the driver cell', () => {
    const car = presetLayout('car_4');
    expect(layoutProblem({ ...car, body: 'spaceship' as never })).toMatch(/forma de vehículo/);
    expect(layoutProblem({ ...car, driver: { row: 5, column: 0 } })).toMatch(/conductor.*fuera/);
    expect(layoutProblem({ ...car, driver: { row: 1, column: 0 } })).toMatch(/conductor/);
    expect(layoutProblem({ ...car, driver: null })).toBeNull();
  });

  it('explains invalid layouts in Spanish', () => {
    const base = { decks: 1, rows: 2, columns: 3 };
    const seat = (number: string, row: number, column: number, deck = 0) => ({
      number,
      deck,
      row,
      column,
    });
    expect(layoutProblem({ ...base, seats: [] })).toMatch(/al menos un puesto/);
    expect(layoutProblem({ ...base, seats: [seat('1', 2, 0)] })).toMatch(/fuera del plano/);
    expect(layoutProblem({ ...base, seats: [seat('1', 0, 0, 1)] })).toMatch(/fuera del plano/);
    expect(layoutProblem({ ...base, seats: [seat('1', 0, 0), seat('2', 0, 0)] })).toMatch(
      /misma casilla/,
    );
    expect(layoutProblem({ ...base, seats: [seat('A1', 0, 0), seat('a1', 0, 1)] })).toMatch(
      /repetido/,
    );
    expect(layoutProblem({ ...base, seats: [seat('12345', 0, 0)] })).toMatch(/1 a 4/);
    expect(layoutProblem({ ...base, columns: 7, seats: [seat('1', 0, 0)] })).toMatch(/columnas/);
  });

  it('renumbers by deck, row and column', () => {
    const seats = renumberSeats([
      { number: 'x', deck: 1, row: 0, column: 0 },
      { number: 'y', deck: 0, row: 1, column: 0 },
      { number: 'z', deck: 0, row: 0, column: 3 },
    ]);
    expect(seats.map((s) => `${s.number}@${s.deck}${s.row}${s.column}`)).toEqual([
      '1@003',
      '2@010',
      '3@100',
    ]);
  });

  it('lets owners and admins manage the fleet', () => {
    expect(roleHasPermission('admin', 'fleet.manage')).toBe(true);
    expect(roleHasPermission('dispatcher', 'fleet.manage')).toBe(false);
  });
});

describe('vehicle plates', () => {
  it('normalizes and validates Venezuelan plates', () => {
    expect(normalizePlate(' ab-123.cd ')).toBe('AB123CD');
    expect(plateProblem('AB123CD')).toBeNull();
    expect(plateProblem('a1b 2c')).toBeNull();
    expect(plateProblem('AB1')).toMatch(/placa/);
    expect(plateProblem('AB123CD45')).toMatch(/placa/);
    expect(plateProblem('AB_123')).toMatch(/placa/);
    // A boat's registration is looser than a plate.
    expect(plateProblem('LN-12', 'boat')).toBeNull();
    expect(plateProblem('LANCHA-DELTA-1', 'boat')).toBeNull();
    expect(plateProblem('LANCHADELTA123', 'boat')).toMatch(/matrícula/);
    expect(plateProblem('A1', 'boat')).toMatch(/matrícula/);
    expect(vehicleName({ plate: 'AB123CD', label: 'Unidad 12' })).toBe('AB123CD · Unidad 12');
    expect(vehicleName({ plate: 'AB123CD', label: null })).toBe('AB123CD');
  });
});

describe('vehicle documents', () => {
  it('is valid, expiring within 30 days, or expired after its last day', () => {
    expect(vehicleDocumentStatus('2026-12-31', '2026-11-01')).toBe('valid');
    expect(vehicleDocumentStatus('2026-12-01', '2026-11-01')).toBe('expiring');
    expect(vehicleDocumentStatus('2026-11-01', '2026-11-01')).toBe('expiring');
    expect(vehicleDocumentStatus('2026-10-31', '2026-11-01')).toBe('expired');
  });

  it('reports the worst status, or null when all are fine', () => {
    expect(worstDocumentStatus([])).toBeNull();
    expect(worstDocumentStatus(['valid', 'valid'])).toBeNull();
    expect(worstDocumentStatus(['valid', 'expiring'])).toBe('expiring');
    expect(worstDocumentStatus(['expiring', 'expired'])).toBe('expired');
  });
});
