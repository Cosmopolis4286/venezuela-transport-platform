import { parseDays, parseImport, splitCells } from './bulk-import.js';

describe('network import parser', () => {
  it('splits quoted cells', () => {
    expect(splitCells('a;"b;c";"d ""e"""', ';')).toEqual(['a', 'b;c', 'd "e"']);
  });

  it('reads days as names, numbers and ranges', () => {
    expect(parseDays('mar+jue')).toEqual([2, 4]);
    expect(parseDays('lun-vie')).toEqual([1, 2, 3, 4, 5]);
    expect(parseDays('vie-lun')).toEqual([0, 1, 5, 6]);
    expect(parseDays('Sáb+Dom')).toEqual([0, 6]);
    expect(parseDays('todos')).toHaveLength(7);
    expect(parseDays('lun+xyz')).toBeNull();
  });

  it('reads a route with its rows and reports bad lines by number', () => {
    const parsed = parseImport(
      [
        'ruta,J-12345678-9,Piacoa – Tucupita,bus',
        'tramo,Piacoa – Tucupita,Piacoa,0',
        'tramo,Piacoa – Tucupita,Tucupita,180',
        'tarifa,Piacoa – Tucupita,Piacoa,Tucupita,"7,5",USD',
        'horario,Piacoa – Tucupita,06:00,mar+jue,2026-12-01,15',
        'horario,Piacoa – Tucupita,6am,mar,2026-12-01,15',
        'tramo,Otra,X,0',
        'foo,1',
      ].join('\n'),
    );
    expect(parsed.routes).toHaveLength(1);
    const route = parsed.routes[0]!;
    expect(route.stops.map((s) => s.minutes)).toEqual([0, 180]);
    expect(route.fares[0]).toMatchObject({ amount: '7.50', currency: 'USD' });
    expect(route.schedules[0]).toMatchObject({
      departureTime: '06:00',
      daysOfWeek: [2, 4],
      seats: 15,
    });
    expect(parsed.errors.map((e) => e.line)).toEqual([6, 7, 8]);
  });
});
