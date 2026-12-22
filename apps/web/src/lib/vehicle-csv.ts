import { VEHICLE_IMPORT_MAX_ROWS, type VehicleImportRow } from '@vtp/shared-types';

export interface ParsedVehicles {
  rows: VehicleImportRow[];
  /** Spanish notes about lines that could not be read (the rest is still imported). */
  problems: string[];
}

const COLUMNS: Record<string, keyof VehicleImportRow> = {
  placa: 'plate',
  nombre: 'label',
  'nombre interno': 'label',
  unidad: 'label',
  marca: 'brand',
  modelo: 'model',
  color: 'color',
  ano: 'year',
  anio: 'year',
};

const normalize = (name: string) =>
  name
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .replace(/ñ/gi, 'n')
    .trim()
    .toLowerCase();

/** Splits CSV text into cells; `"` quotes a cell that holds the separator or a line break. */
function cells(input: string, separator: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < input.length; i += 1) {
    const char = input[i]!;
    if (quoted) {
      if (char === '"' && input[i + 1] === '"') {
        cell += '"';
        i += 1;
      } else if (char === '"') quoted = false;
      else cell += char;
    } else if (char === '"') quoted = true;
    else if (char === separator) {
      row.push(cell);
      cell = '';
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && input[i + 1] === '\n') i += 1;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else cell += char;
  }
  if (cell || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

/**
 * Reads a fleet spreadsheet saved as CSV (ADR-196): a first row with the column names (`placa`
 * is required; `nombre`, `marca`, `modelo`, `color` and `año` are optional) and one vehicle per
 * line. Accepts comma, semicolon or tab separators, as Excel in Spanish saves them.
 */
export function parseVehicleCsv(input: string): ParsedVehicles {
  const text = input.replace(/^﻿/, '');
  const first = text.split(/\r?\n/, 1)[0] ?? '';
  const separator = [';', '\t', ','].reduce((best, candidate) =>
    first.split(candidate).length > first.split(best).length ? candidate : best,
  );
  const table = cells(text, separator);
  const header = (table.shift() ?? []).map((name) => COLUMNS[normalize(name)]);
  if (!header.includes('plate')) {
    return { rows: [], problems: ['Falta la columna «placa» en la primera fila.'] };
  }
  const rows: VehicleImportRow[] = [];
  const problems: string[] = [];
  let truncated = false;
  table.forEach((line, index) => {
    if (line.every((value) => !value.trim())) return;
    const number = index + 2;
    if (rows.length >= VEHICLE_IMPORT_MAX_ROWS) {
      if (!truncated) {
        truncated = true;
        problems.push(
          `Solo se leen ${VEHICLE_IMPORT_MAX_ROWS} vehículos por vez: el resto quedó fuera.`,
        );
      }
      return;
    }
    const row: VehicleImportRow = { plate: '' };
    for (const [column, name] of header.entries()) {
      const value = line[column]?.trim() ?? '';
      if (!name || !value) continue;
      if (name === 'year') {
        const year = Number(value);
        if (!Number.isInteger(year))
          problems.push(`Línea ${number}: el año «${value}» no es un número.`);
        else row.year = year;
      } else row[name] = value;
    }
    rows.push(row);
  });
  return { rows, problems };
}
