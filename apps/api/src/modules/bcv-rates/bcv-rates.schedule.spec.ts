import type { BcvSyncResult } from '@vtp/shared-types';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AppConfigService } from '../../config/app-config.service.js';
import type { DatabaseService } from '../../database/database.service.js';
import { BCV_FIRST_RUN_MS, BCV_RETRY_MS, BcvRatesService } from './bcv-rates.service.js';

const HOUR = 3_600_000;
const failed: BcvSyncResult = { ok: false, rate: null, errors: ['bcv: down', 'dolarapi: down'] };
const worked: BcvSyncResult = {
  ok: true,
  rate: { date: '2026-12-07', unitsPerUsd: '40.000000', source: 'bcv', updatedAt: '' },
  errors: [],
};

function service(hours: number, env = 'development') {
  const config = {
    get: (key: string) => (key === 'BCV_RATE_SYNC_HOURS' ? hours : env),
  } as unknown as AppConfigService;
  const instance = new BcvRatesService({} as DatabaseService, config, []);
  const sync = vi.spyOn(instance, 'sync');
  return { instance, sync };
}

/** The job's schedule (ADR-048): at least 3 runs a day, and a failed run is retried soon. */
describe('BCV rate job schedule', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('runs 10 seconds after start and then every configured hours', async () => {
    const { instance, sync } = service(8);
    sync.mockResolvedValue(worked);
    instance.onApplicationBootstrap();
    await vi.advanceTimersByTimeAsync(BCV_FIRST_RUN_MS - 1);
    expect(sync).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(sync).toHaveBeenCalledTimes(1);
    // In one day (the first run plus the turns at 8, 16 and 24 hours) it runs at least 3 times.
    await vi.advanceTimersByTimeAsync(24 * HOUR);
    expect(sync.mock.calls.length).toBeGreaterThanOrEqual(3);
    instance.onApplicationShutdown();
  });

  it('retries a failed run in 15 minutes, once at a time, until it works', async () => {
    const { instance, sync } = service(8);
    sync.mockResolvedValueOnce(failed).mockResolvedValueOnce(failed).mockResolvedValue(worked);
    instance.onApplicationBootstrap();
    await vi.advanceTimersByTimeAsync(BCV_FIRST_RUN_MS);
    expect(sync).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(BCV_RETRY_MS - 1);
    expect(sync).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(sync).toHaveBeenCalledTimes(2); // failed again: another retry is set
    await vi.advanceTimersByTimeAsync(BCV_RETRY_MS);
    expect(sync).toHaveBeenCalledTimes(3); // worked: no more retries
    await vi.advanceTimersByTimeAsync(BCV_RETRY_MS * 4);
    expect(sync).toHaveBeenCalledTimes(3);
    instance.onApplicationShutdown();
  });

  it('retries also when the run throws', async () => {
    const { instance, sync } = service(6);
    sync.mockRejectedValueOnce(new Error('boom')).mockResolvedValue(worked);
    instance.onApplicationBootstrap();
    await vi.advanceTimersByTimeAsync(BCV_FIRST_RUN_MS);
    await vi.advanceTimersByTimeAsync(BCV_RETRY_MS);
    expect(sync).toHaveBeenCalledTimes(2);
    instance.onApplicationShutdown();
  });

  it('does not run in tests', async () => {
    const { instance, sync } = service(6, 'test');
    instance.onApplicationBootstrap();
    await vi.advanceTimersByTimeAsync(24 * HOUR);
    expect(sync).not.toHaveBeenCalled();
  });
});
