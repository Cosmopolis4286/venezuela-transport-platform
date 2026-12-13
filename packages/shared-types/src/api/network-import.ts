/**
 * Bulk load of the network by platform staff (ADR-093): stops, routes with their stops, fares and
 * schedules, from one CSV. The same request first checks (`apply: false`) and then writes.
 */
export const NETWORK_IMPORT_ROW_KINDS = ['parada', 'ruta', 'tramo', 'tarifa', 'horario'] as const;
export type NetworkImportRowKind = (typeof NETWORK_IMPORT_ROW_KINDS)[number];

/**
 * `ok`: will be (or was) created. `exists`: already there, left as it is. `skipped`: belongs to a
 * route that already exists. `error`: nothing is written while any row has an error.
 */
export type NetworkImportRowStatus = 'ok' | 'exists' | 'skipped' | 'error';

export interface NetworkImportRow {
  /** 1-based line of the file. */
  line: number;
  kind: NetworkImportRowKind;
  status: NetworkImportRowStatus;
  message: string | null;
}

export interface NetworkImportRequest {
  csv: string;
  /** false: only check. true: write, but only if every row is valid. */
  apply: boolean;
}

export interface NetworkImportResult {
  applied: boolean;
  rows: NetworkImportRow[];
  counts: Record<NetworkImportRowStatus, number>;
}

export const NETWORK_IMPORT_MAX_CHARS = 200_000;
