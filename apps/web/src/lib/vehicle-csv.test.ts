import { describe, expect, it } from 'vitest';
import { parseVehicleCsv } from './vehicle-csv';

describe('parseVehicleCsv', () => {
  it('reads comma, semicolon and tab separated files', () => {
    for (const sep of [',', ';', '\t']) {
      const csv =
        ['placa', 'nombre', 'marca', 'año'].join(sep) +
        `\nab123cd${sep}Unidad 1${sep}Encava${sep}2018\n`;
      expect(parseVehicleCsv(csv).rows).toEqual([
        { plate: 'ab123cd', label: 'Unidad 1', brand: 'Encava', year: 2018 },
      ]);
    }
  });

  it('accepts a BOM, quotes, accents in the header and blank lines', () => {
    const csv = '\uFEFFPlaca;Nombre interno;Año\r\n"AB123CD";"Unidad ""12""";2020\r\n\r\n;;\r\n';
    expect(parseVehicleCsv(csv)).toEqual({
      rows: [{ plate: 'AB123CD', label: 'Unidad "12"', year: 2020 }],
      problems: [],
    });
  });

  it('asks for the plate column', () => {
    expect(parseVehicleCsv('nombre,marca\nUnidad,Encava').problems).toEqual([
      'Falta la columna «placa» en la primera fila.',
    ]);
  });

  it('reports a bad year with its line and keeps the vehicle', () => {
    const result = parseVehicleCsv('placa,año\nAB123CD,viejo\nXY999ZZ,2015');
    expect(result.rows).toEqual([{ plate: 'AB123CD' }, { plate: 'XY999ZZ', year: 2015 }]);
    expect(result.problems).toEqual(['Línea 2: el año «viejo» no es un número.']);
  });

  it('stops at 200 vehicles', () => {
    const lines = Array.from({ length: 205 }, (_, i) => `AB${1000 + i}`);
    const result = parseVehicleCsv(`placa\n${lines.join('\n')}`);
    expect(result.rows).toHaveLength(200);
    expect(result.problems).toHaveLength(1);
  });
});
