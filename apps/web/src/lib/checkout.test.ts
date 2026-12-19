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

  it('numbers plain seats four per row', () => {
    const grid = seatGrid({ layout: null, capacity: 10 });
    expect(grid.rows).toBe(3);
    expect(grid.seats).toHaveLength(10);
    expect(grid.seats[5]).toEqual({ number: '6', deck: 0, row: 1, column: 1 });
  });
});

describe('fill', () => {
  it('replaces the placeholders and keeps unknown ones', () => {
    expect(fill('{a} de {b} y {c}', { a: 1, b: 'dos' })).toBe('1 de dos y {c}');
  });
});
