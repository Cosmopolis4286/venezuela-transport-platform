import { toNetworkIso, type BrlRateSource } from '@vtp/shared-types';
import { describeFetchError } from '../bcv-rates/bcv-sources.js';

/** One rate as a source publishes it. */
export interface FetchedBrlRate {
  /** The day the quotation is from (YYYY-MM-DD). */
  date: string;
  /** Reais per US dollar, with 6 decimals. */
  unitsPerUsd: string;
}

export interface BrlRateFetcher {
  readonly source: BrlRateSource;
  fetch(now?: Date): Promise<FetchedBrlRate>;
}

export const BRL_RATE_FETCHERS = Symbol('BRL_RATE_FETCHERS');

const TIMEOUT_MS = 15_000;
const HEADERS = { 'user-agent': 'VTP-rate-sync/1.0', accept: 'application/json' };
const DAY_MS = 86_400_000;

const positive = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value > 0;

/**
 * PTAX's `CotacaoDolarPeriodo`: `{ value: [{ cotacaoVenda: 5.43, dataHoraCotacao: "2026-12-22
 * 13:08:21.526" }, …] }`. The newest quotation of the period is taken (its selling rate: what
 * someone pays to buy dollars), whatever the order of the list.
 */
export function parsePtax(body: unknown): FetchedBrlRate {
  const list = (body as { value?: unknown })?.value;
  if (!Array.isArray(list)) throw new Error('PTAX: no "value" list');
  let newest: { at: string; rate: number } | null = null;
  for (const item of list as { cotacaoVenda?: unknown; dataHoraCotacao?: unknown }[]) {
    if (!positive(item?.cotacaoVenda) || typeof item.dataHoraCotacao !== 'string') continue;
    if (!/^\d{4}-\d{2}-\d{2}/.test(item.dataHoraCotacao)) continue;
    // "YYYY-MM-DD HH:MM:SS.mmm" sorts as text.
    if (!newest || item.dataHoraCotacao > newest.at) {
      newest = { at: item.dataHoraCotacao, rate: item.cotacaoVenda };
    }
  }
  if (!newest) throw new Error('PTAX: no quotation in the period');
  return { date: newest.at.slice(0, 10), unitsPerUsd: newest.rate.toFixed(6) };
}

/**
 * Frankfurter's `GET /v1/latest?base=USD&symbols=BRL`:
 * `{ amount: 1, base: "USD", date: "2026-12-22", rates: { BRL: 5.43 } }` (European Central Bank).
 */
export function parseFrankfurter(body: unknown): FetchedBrlRate {
  const data = body as { date?: unknown; rates?: { BRL?: unknown } };
  const rate = data?.rates?.BRL;
  if (!positive(rate)) throw new Error('Frankfurter: no BRL rate');
  if (typeof data.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(data.date)) {
    throw new Error('Frankfurter: no date');
  }
  return { date: data.date, unitsPerUsd: rate.toFixed(6) };
}

/** PTAX's dates are `MM-DD-YYYY`. */
const odataDay = (ms: number) => {
  const [year, month, day] = toNetworkIso(ms).slice(0, 10).split('-');
  return `${month}-${day}-${year}`;
};

/** Brazil's central bank, official PTAX (free, no key). The last week is asked for, for weekends. */
export class PtaxFetcher implements BrlRateFetcher {
  readonly source = 'ptax' as const;
  constructor(
    private readonly base = 'https://olinda.bcb.gov.br/olinda/servico/PTAX/versao/v1/odata',
  ) {}

  async fetch(now = new Date()): Promise<FetchedBrlRate> {
    const from = odataDay(now.getTime() - 7 * DAY_MS);
    const to = odataDay(now.getTime() + DAY_MS);
    const url =
      `${this.base}/CotacaoDolarPeriodo(dataInicial=@dataInicial,dataFinalCotacao=@dataFinalCotacao)` +
      `?@dataInicial='${from}'&@dataFinalCotacao='${to}'&$top=100&$format=json` +
      `&$select=cotacaoVenda,dataHoraCotacao`;
    const response = await fetch(url, {
      headers: HEADERS,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    }).catch((error: unknown) => {
      throw new Error(describeFetchError(error));
    });
    if (!response.ok) throw new Error(`PTAX answered ${response.status}`);
    return parsePtax(await response.json());
  }
}

/** api.frankfurter.dev, free and without a key; reference rates of the European Central Bank. */
export class FrankfurterFetcher implements BrlRateFetcher {
  readonly source = 'frankfurter' as const;
  constructor(
    private readonly url = 'https://api.frankfurter.dev/v1/latest?base=USD&symbols=BRL',
  ) {}

  async fetch(): Promise<FetchedBrlRate> {
    const response = await fetch(this.url, {
      headers: HEADERS,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    }).catch((error: unknown) => {
      throw new Error(describeFetchError(error));
    });
    if (!response.ok) throw new Error(`Frankfurter answered ${response.status}`);
    return parseFrankfurter(await response.json());
  }
}
