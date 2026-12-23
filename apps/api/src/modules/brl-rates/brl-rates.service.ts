import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from '@nestjs/common';
import {
  BRL_RATE_MAX_AGE_DAYS,
  todayInVenezuela,
  type BrlRate,
  type BrlSyncResult,
} from '@vtp/shared-types';
import { and, desc, eq, gte, lte, max } from 'drizzle-orm';
import { reportJobFailure } from '../../common/alerts/error-alerts.js';
import { AppConfigService } from '../../config/app-config.service.js';
import { DatabaseService } from '../../database/database.service.js';
import { describeFetchError } from '../bcv-rates/bcv-sources.js';
import {
  BCV_MAX_JUMP_PERCENT,
  BCV_RETRY_MS,
  BCV_STALE_CHECK_MS,
} from '../bcv-rates/bcv-rates.service.js';
import { brlRates } from './brl-rates.schema.js';
import { BRL_RATE_FETCHERS, type BrlRateFetcher } from './brl-sources.js';

const DAY_MS = 86_400_000;
/** The first run after the API starts (the BCV job runs at 10 s: they do not start together). */
export const BRL_FIRST_RUN_MS = 25_000;
/** PTAX can carry the next business day's quotation, never further. */
const MAX_DAYS_AHEAD = 4;

const shiftDay = (day: string, days: number) =>
  new Date(Date.parse(`${day}T12:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);

const toRate = (row: typeof brlRates.$inferSelect): BrlRate => ({
  date: row.date,
  unitsPerUsd: row.unitsPerUsd,
  source: row.source,
  updatedAt: row.updatedAt.toISOString(),
});

/**
 * The official real rate for PIX (ADR-227), the little sibling of the BCV job (ADR-048): every
 * `BCV_RATE_SYNC_HOURS` it asks Brazil's central bank (PTAX) and, if that fails, Frankfurter; a run
 * where nothing answers is retried after 15 minutes. Payments use it while it is at most
 * `BRL_RATE_MAX_AGE_DAYS` old; otherwise the rate typed by hand (if any) is used.
 */
@Injectable()
export class BrlRatesService implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(BrlRatesService.name);
  private timers: NodeJS.Timeout[] = [];
  private retry: NodeJS.Timeout | undefined;
  private lastStaleFetch = 0;
  private fetching = false;
  /** Runs in a row in which no source answered. */
  private failures = 0;

  constructor(
    private readonly database: DatabaseService,
    private readonly config: AppConfigService,
    @Inject(BRL_RATE_FETCHERS) private readonly fetchers: BrlRateFetcher[],
  ) {}

  onApplicationBootstrap(): void {
    const hours = this.config.get('BCV_RATE_SYNC_HOURS');
    // Tests call sync() themselves, with fake sources.
    if (!hours || this.config.get('NODE_ENV') === 'test') return;
    const run = () => {
      this.sync()
        .then((result) => {
          if (result.ok) {
            this.failures = 0;
            return;
          }
          this.failed(new Error(result.errors.join('; ')), run);
        })
        .catch((error: unknown) => this.failed(error, run));
    };
    const first = setTimeout(run, BRL_FIRST_RUN_MS);
    const every = setInterval(run, hours * 3_600_000);
    first.unref();
    every.unref();
    this.timers = [first, every];
    this.logger.log(
      `BRL rate sync: every ${hours} h, the first run in ${BRL_FIRST_RUN_MS / 1000} s`,
    );
  }

  onApplicationShutdown(): void {
    for (const timer of this.timers) clearTimeout(timer);
    clearTimeout(this.retry);
  }

  /** The first failure is usual (a source down a minute); the second in a row is reported. */
  private failed(error: unknown, run: () => void): void {
    this.failures += 1;
    this.logger.error(`BRL rate sync failed: ${(error as Error).message}`);
    if (this.failures === 2) reportJobFailure('brl-rate-sync', error);
    if (this.retry) return;
    this.retry = setTimeout(() => {
      this.retry = undefined;
      run();
    }, BCV_RETRY_MS);
    this.retry.unref();
  }

  /**
   * The rate in force today: the newest one dated today or before, at most `BRL_RATE_MAX_AGE_DAYS`
   * old. Null otherwise (payments then use the rate typed by hand, if there is one).
   */
  async current(now = new Date()): Promise<BrlRate | null> {
    const today = todayInVenezuela(now);
    const [row] = await this.database.db
      .select()
      .from(brlRates)
      .where(
        and(lte(brlRates.date, today), gte(brlRates.date, shiftDay(today, -BRL_RATE_MAX_AGE_DAYS))),
      )
      .orderBy(desc(brlRates.date))
      .limit(1);
    // Whoever asks also checks it is fresh, so a timer that did not fire does not leave it old.
    void this.refreshIfStale(now);
    return row ? toRate(row) : null;
  }

  async list(limit = 10): Promise<BrlRate[]> {
    const rows = await this.database.db
      .select()
      .from(brlRates)
      .orderBy(desc(brlRates.date))
      .limit(limit);
    return rows.map(toRate);
  }

  /** Fetches when no source has written for longer than the period plus an hour; throttled. */
  private async refreshIfStale(now: Date): Promise<void> {
    const hours = this.config.get('BCV_RATE_SYNC_HOURS');
    if (!hours || this.config.get('NODE_ENV') === 'test') return;
    if (this.fetching || now.getTime() - this.lastStaleFetch < BCV_STALE_CHECK_MS) return;
    this.lastStaleFetch = now.getTime();
    this.fetching = true;
    try {
      const [{ last }] = (await this.database.db
        .select({ last: max(brlRates.updatedAt) })
        .from(brlRates)) as [{ last: Date | null }];
      if (!last || now.getTime() - last.getTime() > (hours + 1) * 3_600_000) {
        this.logger.warn('The BRL rate is stale: fetching it now');
        await this.sync(now);
      }
    } catch (error) {
      this.logger.error(`Stale BRL rate check failed: ${(error as Error).message}`);
    } finally {
      this.fetching = false;
    }
  }

  /** Fetches the rate now: the first source that answers with a sane value wins. */
  async sync(now = new Date()): Promise<BrlSyncResult> {
    const errors: string[] = [];
    const latest = shiftDay(todayInVenezuela(now), MAX_DAYS_AHEAD);
    for (const fetcher of this.fetchers) {
      try {
        const fetched = await fetcher.fetch(now);
        if (fetched.date > latest) throw new Error(`date ${fetched.date} is too far ahead`);
        const [previous] = await this.database.db
          .select()
          .from(brlRates)
          .where(lte(brlRates.date, fetched.date))
          .orderBy(desc(brlRates.date))
          .limit(1);
        // A rate far from the last one is more likely a bad source or a parsing mistake.
        if (previous) {
          const jump =
            Math.round(
              (Math.abs(Number(fetched.unitsPerUsd) - Number(previous.unitsPerUsd)) /
                Number(previous.unitsPerUsd)) *
                1000,
            ) / 10;
          if (jump > BCV_MAX_JUMP_PERCENT) {
            throw new Error(
              `rate ${fetched.unitsPerUsd} is ${jump} % away from the previous ${previous.unitsPerUsd} (${previous.date})`,
            );
          }
        }
        await this.database.db
          .insert(brlRates)
          .values({ date: fetched.date, unitsPerUsd: fetched.unitsPerUsd, source: fetcher.source })
          .onConflictDoUpdate({
            target: brlRates.date,
            set: {
              unitsPerUsd: fetched.unitsPerUsd,
              source: fetcher.source,
              updatedAt: new Date(),
            },
          });
        const [saved] = await this.database.db
          .select()
          .from(brlRates)
          .where(eq(brlRates.date, fetched.date));
        this.logger.log(
          `BRL rate ${saved!.unitsPerUsd} R$/USD for ${saved!.date} (source: ${saved!.source})`,
        );
        return { ok: true, rate: toRate(saved!), errors };
      } catch (error) {
        errors.push(`${fetcher.source}: ${describeFetchError(error)}`);
      }
    }
    this.logger.error(`No source gave the BRL rate: ${errors.join('; ')}`);
    return { ok: false, rate: null, errors };
  }
}
