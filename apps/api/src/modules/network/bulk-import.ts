import {
  CURRENCIES,
  SERVICE_CLASSES,
  type Currency,
  type NetworkImportRowKind,
  type RouteScope,
  type ServiceClass,
  type StopKind,
  type TransportMode,
} from '@vtp/shared-types';

/** One line of the file, already split into cells. */
export interface ImportLine {
  line: number;
  kind: NetworkImportRowKind;
  cells: string[];
}

export interface ImportParseError {
  line: number;
  kind: NetworkImportRowKind;
  message: string;
}

export interface ImportStop {
  line: number;
  kind: StopKind;
  name: string;
  city: string;
  state: string;
  address: string | null;
  latitude: number | null;
  longitude: number | null;
}

export interface ImportRoute {
  line: number;
  rif: string;
  name: string;
  mode: TransportMode | undefined;
  scope: RouteScope | undefined;
  stops: { line: number; ref: string; minutes: number }[];
  fares: { line: number; from: string; to: string; amount: string; currency: Currency }[];
  schedules: {
    line: number;
    departureTime: string;
    daysOfWeek: number[];
    validFrom: string;
    validUntil: string | null;
    seats: number;
    serviceClass: ServiceClass;
  }[];
}

export interface ParsedImport {
  stops: ImportStop[];
  routes: ImportRoute[];
  errors: ImportParseError[];
}

const KIND_NAMES = new Set(['parada', 'ruta', 'tramo', 'tarifa', 'horario']);

const plain = (value: string) => value.normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase();

/** The delimiter used by the first non-empty line: `;`, `,` or a tab. */
function delimiterOf(text: string): string {
  const first = text.split(/\r?\n/).find((l) => l.trim() && !l.trim().startsWith('#')) ?? '';
  const counts = [';', '\t', ','].map((d) => [d, first.split(d).length - 1] as const);
  return counts.sort((a, b) => b[1] - a[1])[0]![0];
}

/** Splits one line, honouring double quotes (`"Terminal, central"`, `""` for a quote). */
export function splitCells(line: string, delimiter: string): string[] {
  const cells: string[] = [];
  let current = '';
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const char = line[i]!;
    if (quoted) {
      if (char === '"' && line[i + 1] === '"') {
        current += '"';
        i++;
      } else if (char === '"') quoted = false;
      else current += char;
    } else if (char === '"') quoted = true;
    else if (char === delimiter) {
      cells.push(current.trim());
      current = '';
    } else current += char;
  }
  cells.push(current.trim());
  return cells;
}

const DAY_NAMES: Record<string, number> = {
  dom: 0,
  lun: 1,
  mar: 2,
  mie: 3,
  jue: 4,
  vie: 5,
  sab: 6,
};

function dayOf(token: string): number | null {
  if (/^[0-6]$/.test(token)) return Number(token);
  return DAY_NAMES[plain(token).slice(0, 3)] ?? null;
}

/** `lun-vie`, `mar+jue`, `todos`, `1-5`, `0+6`. Null when something is not a day. */
export function parseDays(input: string): number[] | null {
  const text = plain(input);
  if (['todos', 'diario', 'todos los dias'].includes(text)) return [0, 1, 2, 3, 4, 5, 6];
  const days = new Set<number>();
  for (const part of text.split(/[+\s/]+/).filter(Boolean)) {
    const range = part.split('-');
    if (range.length === 1) {
      const day = dayOf(part);
      if (day === null) return null;
      days.add(day);
    } else if (range.length === 2) {
      const from = dayOf(range[0]!);
      const to = dayOf(range[1]!);
      if (from === null || to === null) return null;
      // A range may wrap past Saturday (`vie-lun`).
      for (let d = from; ; d = (d + 1) % 7) {
        days.add(d);
        if (d === to) break;
      }
    } else return null;
  }
  return days.size ? [...days].sort((a, b) => a - b) : null;
}

const MODE_NAMES: Record<string, TransportMode> = {
  bus: 'bus',
  autobus: 'bus',
  car: 'car',
  carro: 'car',
  'por puesto': 'car',
  taxi: 'car',
  motorcycle: 'motorcycle',
  moto: 'motorcycle',
  mototaxi: 'motorcycle',
  boat: 'boat',
  lancha: 'boat',
  bongo: 'boat',
  curiara: 'boat',
};
const SCOPE_NAMES: Record<string, RouteScope> = {
  interurban: 'interurban',
  interurbana: 'interurban',
  suburban: 'suburban',
  suburbana: 'suburban',
};
const KIND_STOP_NAMES: Record<string, StopKind> = {
  terminal: 'terminal',
  stop: 'stop',
  parada: 'stop',
  dock: 'dock',
  embarcadero: 'dock',
  muelle: 'dock',
};
const CLASS_NAMES: Record<string, ServiceClass> = {
  standard: 'standard',
  estandar: 'standard',
  normal: 'standard',
  convencional: 'standard',
  comfort: 'comfort',
  confort: 'comfort',
  premium: 'premium',
  executive: 'executive',
  ejecutivo: 'executive',
  sleeper: 'sleeper',
  cama: 'sleeper',
};

const TIME = /^([01]?\d|2[0-3]):([0-5]\d)$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

function realDate(value: string): boolean {
  if (!DATE.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
}

function decimal(value: string): string | null {
  const text = value.replace(',', '.').trim();
  if (!/^\d+(\.\d{1,2})?$/.test(text) || Number(text) <= 0) return null;
  return Number(text).toFixed(2);
}

/**
 * Reads the file. Every line starts with its kind (`parada`, `ruta`, `tramo`, `tarifa`,
 * `horario`); blank lines, `#` comments and a header starting with `tipo` are ignored. Problems
 * are returned with their line, never thrown.
 */
export function parseImport(text: string): ParsedImport {
  const delimiter = delimiterOf(text);
  const out: ParsedImport = { stops: [], routes: [], errors: [] };
  const routeByName = new Map<string, ImportRoute>();
  const fail = (line: number, kind: NetworkImportRowKind, message: string) =>
    out.errors.push({ line, kind, message });

  text.split(/\r?\n/).forEach((raw, index) => {
    const line = index + 1;
    const trimmed = raw.trim();
    if (!trimmed || trimmed.startsWith('#')) return;
    const [first = '', ...cells] = splitCells(raw, delimiter);
    const kindName = plain(first);
    if (kindName === 'tipo') return;
    if (!KIND_NAMES.has(kindName)) {
      fail(
        line,
        'parada',
        `Fila desconocida «${first}»: usa parada, ruta, tramo, tarifa u horario`,
      );
      return;
    }
    const kind = kindName as NetworkImportRowKind;
    const cell = (i: number) => cells[i] ?? '';

    if (kind === 'parada') {
      const stopKind = KIND_STOP_NAMES[plain(cell(0))];
      if (!stopKind)
        return fail(line, kind, 'El tipo de parada es «terminal», «parada» o «embarcadero»');
      const [name, city, state] = [cell(1), cell(2), cell(3)];
      if (!name || !city || !state) return fail(line, kind, 'Faltan nombre, ciudad o estado');
      const lat = cell(4) ? Number(cell(4).replace(',', '.')) : null;
      const lon = cell(5) ? Number(cell(5).replace(',', '.')) : null;
      if ((lat === null) !== (lon === null))
        return fail(line, kind, 'La latitud y la longitud van juntas');
      if (
        lat !== null &&
        lon !== null &&
        (!Number.isFinite(lat) ||
          !Number.isFinite(lon) ||
          Math.abs(lat) > 90 ||
          Math.abs(lon) > 180)
      )
        return fail(line, kind, 'Coordenadas fuera de rango');
      out.stops.push({
        line,
        kind: stopKind,
        name,
        city,
        state,
        address: cell(6) || null,
        latitude: lat,
        longitude: lon,
      });
      return;
    }

    if (kind === 'ruta') {
      const [rif, name] = [cell(0), cell(1)];
      if (!rif || !name) return fail(line, kind, 'Faltan el RIF de la empresa o el nombre');
      const mode = cell(2) ? MODE_NAMES[plain(cell(2))] : undefined;
      if (cell(2) && !mode) return fail(line, kind, 'Modo desconocido: bus, carro o moto');
      const scope = cell(3) ? SCOPE_NAMES[plain(cell(3))] : undefined;
      if (cell(3) && !scope)
        return fail(line, kind, 'Alcance desconocido: interurbana o suburbana');
      const key = plain(name);
      if (routeByName.has(key)) return fail(line, kind, 'Esa ruta ya está en el archivo');
      const route: ImportRoute = {
        line,
        rif,
        name,
        mode,
        scope,
        stops: [],
        fares: [],
        schedules: [],
      };
      routeByName.set(key, route);
      out.routes.push(route);
      return;
    }

    const route = routeByName.get(plain(cell(0)));
    if (!route)
      return fail(line, kind, `La ruta «${cell(0)}» no está declarada arriba (fila «ruta»)`);

    if (kind === 'tramo') {
      const minutes = Number(cell(2));
      if (!cell(1) || !Number.isInteger(minutes) || minutes < 0)
        return fail(line, kind, 'Indica la parada y los minutos desde el origen (entero ≥ 0)');
      route.stops.push({ line, ref: cell(1), minutes });
    } else if (kind === 'tarifa') {
      const amount = decimal(cell(3));
      const currency = (cell(4) || 'USD').toUpperCase() as Currency;
      if (!cell(1) || !cell(2)) return fail(line, kind, 'Faltan las paradas «desde» y «hasta»');
      if (!amount)
        return fail(line, kind, 'El monto debe ser mayor que cero, con hasta 2 decimales');
      if (!CURRENCIES.includes(currency)) return fail(line, kind, 'La moneda es USD o VES');
      route.fares.push({ line, from: cell(1), to: cell(2), amount, currency });
    } else {
      const time = TIME.exec(cell(1));
      const days = parseDays(cell(2));
      const seats = Number(cell(4));
      const serviceClass = cell(5) ? CLASS_NAMES[plain(cell(5))] : 'standard';
      if (!time) return fail(line, kind, 'La hora va como HH:MM, por ejemplo 06:30');
      if (!days) return fail(line, kind, 'Días no válidos: usa lun-vie, mar+jue, todos…');
      if (!realDate(cell(3))) return fail(line, kind, 'La fecha «desde» va como AAAA-MM-DD');
      if (cell(6) && (!realDate(cell(6)) || cell(6) < cell(3)))
        return fail(line, kind, 'La fecha «hasta» es AAAA-MM-DD y no va antes de «desde»');
      if (!Number.isInteger(seats) || seats < 1 || seats > 100)
        return fail(line, kind, 'Los asientos son un número entre 1 y 100');
      if (!serviceClass || !SERVICE_CLASSES.includes(serviceClass))
        return fail(
          line,
          kind,
          'Clase desconocida: convencional, confort, ejecutivo, premium o cama',
        );
      route.schedules.push({
        line,
        departureTime: `${time[1]!.padStart(2, '0')}:${time[2]}`,
        daysOfWeek: days,
        validFrom: cell(3),
        validUntil: cell(6) || null,
        seats,
        serviceClass,
      });
    }
  });
  return out;
}
