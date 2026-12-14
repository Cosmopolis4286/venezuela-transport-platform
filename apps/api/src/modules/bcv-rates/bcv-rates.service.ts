import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from '@nestjs/common';
import {
  BCV_RATE_MAX_AGE_DAYS,
  todayInVenezuela,
  type BcvRate,
  type BcvSyncResult,
} from '@vtp/shared-types';
import { and, desc, eq, gte, lte, max, ne } from 'drizzle-orm';
import { reportJobFailure } from '../../common/alerts/error-alerts.js';
import { AppConfigService } from '../../config/app-config.service.js';
import { DatabaseService } from '../../database/database.service.js';
import { bcvRates } from '../fiscal/fiscal.schema.js';
import { recordChanges } from '../history/history.js';
import { BCV_RATE_FETCHERS, describeFetchError, type BcvRateFetcher } from './bcv-sources.js';

const DAY_MS = 86_400_000;
/** A run in which no source answered is tried again after this long, not at the next turn. */
export const BCV_RETRY_MS = 15 * 60_000;
/** A stale rate triggers a fetch at most this often, however many requests ask for it. */
export const BCV_STALE_CHECK_MS = 10 * 60_000;
/** How often the watchdog checks that the rate is fresh (the job itself runs every N hours). */
export const BCV_WATCHDOG_MS = 30 * 60_000;
/** A typed rate this far from the official one is called out (percent). */
const MANUAL_DIFFERS_PERCENT = 5;
/**
 * A fetched rate this far from the previous official one is refused as a probable parsing
 * mistake or a bad source (percent); staff confirm it with `replaceManual` (ADR-099).
 */
export const BCV_MAX_JUMP_PERCENT = 15;
/** The first run after the API starts. */
export const BCV_FIRST_RUN_MS = 10_000;
/** The BCV publishes in the afternoon the rate of the next business day (up to 4 days ahead). */
const MAX_DAYS_AHEAD = 4;

const shiftDay = (day: string, days: number) =>
  new Date(Date.parse(`${day}T12:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);

type BcvRateRow = typeof bcvRates.$inferSelect;
const toRate = (row: BcvRateRow): BcvRate => ({
  date: row.date,
  unitsPerUsd: row.unitsPerUsd,
  source: row.source,
  updatedAt: row.updatedAt.toISOString(),
});

/**
 * The BCV's official bolívar rate (ADR-048). A job fetches it every `BCV_RATE_SYNC_HOURS` (6 by
 * default, 8 at most: at least 3 times a day) from the BCV's website, or from DolarApi when the
 * website fails, and saves it by its "fecha valor". A run that fails is retried after 15 minutes. Bolívar prices of bookings and trip packs use the rate in force; staff can type
 * one when both sources fail; the job replaces a typed rate only when the official one is 5 % or
 * more away from it (ADR-104).
 */
@Injectable()
export class BcvRatesService implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(BcvRatesService.name);
  private timers: NodeJS.Timeout[] = [];
  private retry: NodeJS.Timeout | undefined;
  private lastStaleFetch = 0;
  private fetching: Promise<unknown> | null = null;
  /** Runs of the job in a row in which no source answered. */
  private failures = 0;

  constructor(
    private readonly database: DatabaseService,
    private readonly config: AppConfigService,
    @Inject(BCV_RATE_FETCHERS) private readonly fetchers: BcvRateFetcher[],
  ) {}

  onApplicationBootstrap(): void {
    const hours = this.config.get('BCV_RATE_SYNC_HOURS');
    // Tests call sync() themselves, with fake sources.
    if (!hours || this.config.get('NODE_ENV') === 'test') return;
    const run = () => {
      this.sync()
        .then((result) => {
          if (!result.ok) {
            this.failures += 1;
            // The first failure is usual (a source down for a minute); the second in a row is not.
            if (this.failures === 2) {
              reportJobFailure('bcv-rate-sync', new Error(result.errors.join('; ')));
            }
            this.retrySoon(run);
          } else {
            this.failures = 0;
          }
        })
        .catch((error: unknown) => {
          this.logger.error(`BCV rate sync failed: ${(error as Error).message}`);
          this.failures += 1;
          if (this.failures === 2) reportJobFailure('bcv-rate-sync', error);
          this.retrySoon(run);
        });
    };
    const first = setTimeout(run, BCV_FIRST_RUN_MS);
    const every = setInterval(run, hours * 3_600_000);
    // The timers above are lost when the process sleeps or restarts often (a laptop, a small
    // server): this one only looks, and fetches when the saved rate has gone stale (ADR-096).
    const watchdog = setInterval(() => void this.refreshIfStale(), BCV_WATCHDOG_MS);
    first.unref();
    every.unref();
    watchdog.unref();
    this.timers = [first, every, watchdog];
    this.logger.log(
      `BCV rate sync: every ${hours} h, the first run in ${BCV_FIRST_RUN_MS / 1000} s`,
    );
  }

  onApplicationShutdown(): void {
    for (const timer of this.timers) clearTimeout(timer);
    clearTimeout(this.retry);
  }

  /** One pending retry at a time: a run that fails while another retry waits does not add one. */
  private retrySoon(run: () => void): void {
    if (this.retry) return;
    this.retry = setTimeout(() => {
      this.retry = undefined;
      run();
    }, BCV_RETRY_MS);
    this.retry.unref();
  }

  /**
   * The rate in force today: the newest one whose "fecha valor" has arrived, if it is at most
   * `BCV_RATE_MAX_AGE_DAYS` old. Null otherwise: then nothing is charged in bolívares.
   */
  async current(now = new Date()): Promise<BcvRate | null> {
    const today = todayInVenezuela(now);
    const [row] = await this.database.db
      .select()
      .from(bcvRates)
      .where(
        and(lte(bcvRates.date, today), gte(bcvRates.date, shiftDay(today, -BCV_RATE_MAX_AGE_DAYS))),
      )
      .orderBy(desc(bcvRates.date))
      .limit(1);
    // Whoever asks for the rate also checks it is fresh: a stale one starts a fetch in the
    // background (throttled), so a rate never stays old just because a timer did not fire.
    void this.refreshIfStale(now);
    return row ? toRate(row) : null;
  }

  /**
   * True when no source has written a rate for longer than the job's period plus an hour (or
   * never): the job is not running, or every source fails. Typed rates do not count.
   */
  async isStale(now = new Date()): Promise<boolean> {
    const hours = this.config.get('BCV_RATE_SYNC_HOURS');
    const [{ last }] = (await this.database.db
      .select({ last: max(bcvRates.updatedAt) })
      .from(bcvRates)
      .where(ne(bcvRates.source, 'manual'))) as [{ last: Date | null }];
    return !last || now.getTime() - last.getTime() > (hours + 1) * 3_600_000;
  }

  /**
   * Starts a fetch in the background when the rate is stale; never more than one at a time, and
   * not more often than every ten minutes. Off in tests and when the job is off.
   */
  refreshIfStale(now = new Date()): Promise<boolean> {
    if (!this.config.get('BCV_RATE_SYNC_HOURS') || this.config.get('NODE_ENV') === 'test') {
      return Promise.resolve(false);
    }
    if (this.fetching || now.getTime() - this.lastStaleFetch < BCV_STALE_CHECK_MS) {
      return Promise.resolve(false);
    }
    this.lastStaleFetch = now.getTime();
    const task = this.isStale(now)
      .then(async (stale) => {
        if (!stale) return false;
        this.logger.warn('The BCV rate is stale: fetching it now');
        await this.sync(now);
        return true;
      })
      .catch((error: unknown) => {
        this.logger.error(`Stale BCV rate check failed: ${(error as Error).message}`);
        return false;
      })
      .finally(() => {
        this.fetching = null;
      });
    this.fetching = task;
    return task;
  }

  async list(limit = 60): Promise<BcvRate[]> {
    const rows = await this.database.db
      .select()
      .from(bcvRates)
      .orderBy(desc(bcvRates.date))
      .limit(limit);
    return rows.map(toRate);
  }

  /** Fetches the rate now: the first source that answers wins. */
  async sync(
    now = new Date(),
    options: { replaceManual?: boolean; userId?: string } = {},
  ): Promise<BcvSyncResult> {
    const errors: string[] = [];
    const latest = shiftDay(todayInVenezuela(now), MAX_DAYS_AHEAD);
    for (const fetcher of this.fetchers) {
      try {
        const fetched = await fetcher.fetch();
        if (fetched.date > latest) throw new Error(`date ${fetched.date} is too far ahead`);
        if (!options.replaceManual) {
          const [previous] = await this.database.db
            .select()
            .from(bcvRates)
            .where(and(lte(bcvRates.date, fetched.date), ne(bcvRates.source, 'manual')))
            .orderBy(desc(bcvRates.date))
            .limit(1);
          const jump = previous
            ? Math.round(
                (Math.abs(Number(fetched.unitsPerUsd) - Number(previous.unitsPerUsd)) /
                  Number(previous.unitsPerUsd)) *
                  1000,
              ) / 10
            : 0;
          if (jump > BCV_MAX_JUMP_PERCENT) {
            throw new Error(
              `rate ${fetched.unitsPerUsd} is ${jump} % away from the previous ${previous!.unitsPerUsd} (${previous!.date}); confirm it by hand`,
            );
          }
        }
        const [existing] = await this.database.db
          .select()
          .from(bcvRates)
          .where(eq(bcvRates.date, fetched.date));
        const typed = existing?.source === 'manual' ? existing : undefined;
        const differsPercent = typed
          ? Math.round(
              (Math.abs(Number(typed.unitsPerUsd) - Number(fetched.unitsPerUsd)) /
                Number(fetched.unitsPerUsd)) *
                1000,
            ) / 10
          : 0;
        // An official rate that passed the checks above corrects a typed one that is far from it
        // (a typing mistake must not stand); a typed one close to it is kept (ADR-104).
        const autoReplace = Boolean(typed) && differsPercent >= MANUAL_DIFFERS_PERCENT;
        const overwriteManual = options.replaceManual || autoReplace;
        const [row] = await this.database.db
          .insert(bcvRates)
          .values({ date: fetched.date, unitsPerUsd: fetched.unitsPerUsd, source: fetcher.source })
          .onConflictDoUpdate({
            target: bcvRates.date,
            set: {
              unitsPerUsd: fetched.unitsPerUsd,
              source: fetcher.source,
              updatedAt: new Date(),
            },
            // A rate typed by staff stays as typed unless it is far from the official one, or
            // staff ask to replace it.
            ...(overwriteManual ? {} : { setWhere: ne(bcvRates.source, 'manual') }),
          })
          .returning();
        const saved =
          row ??
          (
            await this.database.db.select().from(bcvRates).where(eq(bcvRates.date, fetched.date))
          )[0]!;
        await recordChanges(this.database.db, {
          entity: 'bcv_rate',
          userId: options.userId,
          changes: [
            {
              key: saved.date,
              from: existing
                ? { unitsPerUsd: existing.unitsPerUsd, source: existing.source }
                : null,
              to: { unitsPerUsd: saved.unitsPerUsd, source: saved.source },
            },
          ],
        });
        this.logger.log(
          `BCV rate ${saved.unitsPerUsd} Bs/USD for ${saved.date} (source: ${saved.source})`,
        );
        let keptManual: BcvSyncResult['keptManual'] = null;
        let replacedManual: BcvSyncResult['replacedManual'] = null;
        if (typed && autoReplace && !options.replaceManual) {
          replacedManual = {
            date: typed.date,
            typed: typed.unitsPerUsd,
            official: fetched.unitsPerUsd,
            differsPercent,
          };
          this.logger.warn(
            `The typed BCV rate ${typed.unitsPerUsd} for ${typed.date} differed ${differsPercent} % from the official ${fetched.unitsPerUsd} and was replaced`,
          );
        } else if (typed && !options.replaceManual) {
          keptManual = {
            date: typed.date,
            typed: typed.unitsPerUsd,
            official: fetched.unitsPerUsd,
            differsPercent,
          };
        }
        return { ok: true, rate: toRate(saved), errors, keptManual, replacedManual };
      } catch (error) {
        errors.push(`${fetcher.source}: ${describeFetchError(error)}`);
      }
    }
    this.logger.error(`No source gave the BCV rate: ${errors.join('; ')}`);
    return { ok: false, rate: null, errors };
  }
}
