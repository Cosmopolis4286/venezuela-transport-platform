import { effectiveBody, effectiveDriver } from '@vtp/shared-types';
import { describe, expect, it } from 'vitest';
import { fill, parsePassengers, seatGrid } from './checkout';

function form(entries: [string, string][]) {
  const data = new FormData();
  for (const [name, value] of entries) data.append(name, value);
  return data;
}

describe('parsePassengers', () => {
  it('pairs each person with the seat in the same position', () => {
    const people = parsePassengers(
      form([
        ['seat', '12'],
        ['seat', '13'],
        ['firstName', ' Ana '],
        ['lastName', 'Pérez'],
        ['documentType', 'V'],
        ['documentNumber', '12345678'],
        ['firstName', 'Luis'],
        ['lastName', 'Rojas'],
        ['documentType', 'P'],
        ['documentNumber', 'A1234567'],
      ]),
    );
    expect(people).toEqual([
      {
        seatNumber: '12',
        firstName: 'Ana',
        lastName: 'Pérez',
        documentType: 'V',
        documentNumber: '12345678',
      },
      {
        seatNumber: '13',
        firstName: 'Luis',
        lastName: 'Rojas',
        documentType: 'P',
        documentNumber: 'A1234567',
      },
    ]);
  });

  it('buys open tickets without seats and ignores an unknown document type', () => {
    const [person] = parsePassengers(
      form([
        ['firstName', 'Ana'],
        ['lastName', 'Pérez'],
        ['documentType', 'X'],
        ['documentNumber', '1'],
      ]),
    );
    expect(person).toEqual({
      firstName: 'Ana',
      lastName: 'Pérez',
      documentType: 'V',
      documentNumber: '1',
    });
    expect(person).not.toHaveProperty('seatNumber');
  });

  it('returns nobody when nothing was filled in', () => {
    expect(parsePassengers(form([['seat', '1']]))).toEqual([]);
  });
});

describe('seatGrid', () => {
  it('uses the map when there is one', () => {
    const layout = { decks: 1, rows: 1, columns: 1, seats: [] };
    expect(seatGrid({ layout, capacity: 40 })).toBe(layout);
  });

  it('draws a car with the driver for a four-seat departure without a map', () => {
    const grid = seatGrid({ layout: null, capacity: 4 });
    expect(grid.seats.map((s) => s.number)).toEqual(['1', '2', '3', '4']);
    expect(effectiveBody(grid)).toBe('car');
    // The steering wheel takes the front-left cell: no seat is sold there.
    expect(effectiveDriver(grid)).toEqual({ row: 0, column: 0 });
    expect(grid.seats.some((s) => s.row === 0 && s.column === 0)).toBe(false);
  });

  it('draws a van for a fifteen-seat departure without a map', () => {
    const grid = seatGrid({ layout: null, capacity: 15 });
    expect(grid.seats).toHaveLength(15);
    expect(effectiveBody(grid)).toBe('van');
  });
});

describe('fill', () => {
  it('replaces the placeholders and keeps unknown ones', () => {
    expect(fill('{a} de {b} y {c}', { a: 1, b: 'dos' })).toBe('1 de dos y {c}');
  });
});

import {
  allValid,
  cleanDocument,
  cleanName,
  phoneError,
  tidyName,
  validatePassengers,
} from './checkout';

describe('validatePassengers', () => {
  const ana = {
    firstName: 'Ana',
    lastName: 'Pérez',
    documentType: 'V' as const,
    documentNumber: '12345678',
  };
  it('accepts normal data, accents and compound names', () => {
    expect(
      allValid(
        validatePassengers([
          ana,
          { ...ana, firstName: 'María José', lastName: "D'Ávila-Rojas", documentNumber: '9876543' },
        ]),
      ),
    ).toBe(true);
  });
  it('flags short or odd names', () => {
    const [errors] = validatePassengers([{ ...ana, firstName: 'A', lastName: 'R2D2' }]);
    expect(errors).toEqual({ firstName: 'nameShort', lastName: 'nameInvalid' });
  });
  it('checks cédula and passport lengths', () => {
    expect(validatePassengers([{ ...ana, documentNumber: '1234' }])[0]?.documentNumber).toBe(
      'documentVe',
    );
    expect(
      validatePassengers([{ ...ana, documentType: 'P', documentNumber: 'AB12' }])[0]
        ?.documentNumber,
    ).toBe('documentPassport');
    expect(
      allValid(validatePassengers([{ ...ana, documentType: 'P', documentNumber: 'ab123456' }])),
    ).toBe(true);
  });
  it('flags the same document twice, on the later passenger', () => {
    const result = validatePassengers([ana, { ...ana, firstName: 'Luis' }]);
    expect(result[0]).toEqual({});
    expect(result[1]?.documentNumber).toBe('documentDuplicate');
  });
});

describe('cleaning', () => {
  it('keeps letters in names and drops digits and symbols', () => {
    expect(cleanName('Ana2 Pérez!')).toBe('Ana Pérez');
    expect(tidyName('  José   Luis ')).toBe('José Luis');
  });
  it('keeps digits for cédulas and capitals for passports', () => {
    expect(cleanDocument('V', '12.345.678-9')).toBe('123456789');
    expect(cleanDocument('P', 'ab-123 456')).toBe('AB123456');
  });
});

describe('phoneError', () => {
  it('accepts empty, Venezuelan mobiles and international numbers', () => {
    expect(phoneError('')).toBe(false);
    expect(phoneError('0412-1234567')).toBe(false);
    expect(phoneError('+58 424 1234567')).toBe(false);
    expect(phoneError('+55 92 91234 5678')).toBe(false);
  });
  it('rejects landlines and short numbers', () => {
    expect(phoneError('0285-1234567')).toBe(true);
    expect(phoneError('12345')).toBe(true);
  });
});

import { mergeSaved, parseSaved, suggestSeats, type SeatGrid } from './checkout';

describe('suggestSeats', () => {
  // Two rows of four seats, with an aisle where column 2 would be. Numbers are `row.column`.
  const seats = [0, 1].flatMap((row) =>
    [0, 1, 3, 4].map((column) => ({ number: `${row}.${column}`, deck: 0, row, column })),
  );
  const grid: SeatGrid = { decks: 1, rows: 2, columns: 5, seats };
  it('finds side-by-side free seats, not across the aisle', () => {
    expect(suggestSeats(grid, [], 2)).toEqual({ seats: ['0.0', '0.1'], together: true });
    expect(suggestSeats(grid, ['0.0'], 2)).toEqual({ seats: ['0.3', '0.4'], together: true });
  });
  it('moves to the next row when the first has no room', () => {
    expect(suggestSeats(grid, ['0.0', '0.1', '0.3', '0.4'], 2).seats).toEqual(['1.0', '1.1']);
  });
  it('falls back to the nearest free seats when nobody can sit together', () => {
    const result = suggestSeats(grid, ['0.1', '0.4', '1.0', '1.3'], 3);
    expect(result.together).toBe(false);
    expect(result.seats).toEqual(['0.0', '0.3', '1.1']);
  });
  it('handles one passenger and a full bus', () => {
    expect(suggestSeats(grid, [], 1)).toEqual({ seats: ['0.0'], together: true });
    expect(
      suggestSeats(
        grid,
        seats.map((s) => s.number),
        2,
      ).seats,
    ).toEqual([]);
  });
});

describe('saved travelers', () => {
  const ana = {
    firstName: 'Ana',
    lastName: 'Pérez',
    documentType: 'V' as const,
    documentNumber: '1234567',
  };
  it('puts the newest first, one per document, at most six', () => {
    const many = Array.from({ length: 8 }, (_, i) => ({
      ...ana,
      documentNumber: String(1000000 + i),
    }));
    expect(mergeSaved(many, [ana])).toHaveLength(6);
    expect(mergeSaved([ana], [{ ...ana, firstName: 'Anita' }])).toEqual([
      { ...ana, firstName: 'Anita' },
    ]);
  });
  it('ignores damaged storage', () => {
    expect(parseSaved(null)).toEqual([]);
    expect(parseSaved('{oops')).toEqual([]);
    expect(parseSaved('[{"firstName":1}]')).toEqual([]);
    expect(parseSaved(JSON.stringify([ana]))).toEqual([ana]);
  });
});
