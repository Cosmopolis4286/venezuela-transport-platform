import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TtlCache } from './ttl-cache.js';

describe('TtlCache', () => {
  beforeEach(() => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.useRealTimers();
  });

  it('computes once for the same key inside the ttl and again after it', async () => {
    const cache = new TtlCache<number>(1000);
    const compute = vi.fn(async () => 7);
    await cache.get('a', compute);
    await cache.get('a', compute);
    expect(compute).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(1001);
    await cache.get('a', compute);
    expect(compute).toHaveBeenCalledTimes(2);
  });

  it('shares one computation between simultaneous callers', async () => {
    const cache = new TtlCache<number>(1000);
    let release!: (n: number) => void;
    const compute = vi.fn(() => new Promise<number>((resolve) => (release = resolve)));
    const all = Promise.all([
      cache.get('a', compute),
      cache.get('a', compute),
      cache.get('a', compute),
    ]);
    release(5);
    expect(await all).toEqual([5, 5, 5]);
    expect(compute).toHaveBeenCalledTimes(1);
  });

  it('does not keep failures', async () => {
    const cache = new TtlCache<number>(1000);
    await expect(cache.get('a', async () => Promise.reject(new Error('x')))).rejects.toThrow('x');
    expect(await cache.get('a', async () => 3)).toBe(3);
  });

  it('keeps keys apart, drops the oldest past the limit and clears on demand', async () => {
    const cache = new TtlCache<string>(1000, 2);
    const compute = vi.fn(async () => 'v');
    await cache.get('a', compute);
    await cache.get('b', compute);
    await cache.get('c', compute);
    await cache.get('a', compute);
    expect(compute).toHaveBeenCalledTimes(4);
    cache.clear();
    await cache.get('c', compute);
    expect(compute).toHaveBeenCalledTimes(5);
  });

  it('is bypassed in tests', async () => {
    vi.stubEnv('NODE_ENV', 'test');
    const cache = new TtlCache<number>(1000);
    const compute = vi.fn(async () => 1);
    await cache.get('a', compute);
    await cache.get('a', compute);
    expect(compute).toHaveBeenCalledTimes(2);
  });
});
