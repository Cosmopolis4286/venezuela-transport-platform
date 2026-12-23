import { createHash } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import { RedisThrottlerStorage } from './redis-throttler.storage.js';

describe('RedisThrottlerStorage', () => {
  it('uses an atomic Redis script and hashes tracker keys before storing them', async () => {
    const evalCommand = vi.fn().mockResolvedValue([4, 25_000, 0, 0]);
    const client = { eval: evalCommand, isOpen: false, quit: vi.fn() };
    const storage = new RedisThrottlerStorage(client as never);

    await expect(
      storage.increment('192.0.2.25:/auth/login', 60_000, 10, 0, 'default'),
    ).resolves.toEqual({
      totalHits: 4,
      timeToExpire: 25,
      isBlocked: false,
      timeToBlockExpire: 0,
    });

    const keys = evalCommand.mock.calls[0]![1].keys as string[];
    expect(keys[0]).toContain(createHash('sha256').update('192.0.2.25:/auth/login').digest('hex'));
    expect(keys.join(' ')).not.toContain('192.0.2.25');
    expect(new Set(keys.map((redisKey) => redisKey.match(/\{[^}]+\}/)?.[0])).size).toBe(1);
    expect(evalCommand.mock.calls[0]![1].arguments).toEqual(['60000', '10', '0']);
  });

  it('returns block state and expiry from Redis', async () => {
    const client = {
      eval: vi.fn().mockResolvedValue([11, 30_000, 1, 15_000]),
      isOpen: false,
      quit: vi.fn(),
    };
    const storage = new RedisThrottlerStorage(client as never);

    await expect(
      storage.increment('tracker', 60_000, 10, 15_000, 'default'),
    ).resolves.toMatchObject({
      totalHits: 11,
      timeToExpire: 30,
      isBlocked: true,
      timeToBlockExpire: 15,
    });
  });

  it('rejects malformed Redis responses instead of silently disabling limits', async () => {
    const client = {
      eval: vi.fn().mockResolvedValue('unexpected'),
      isOpen: false,
      quit: vi.fn(),
    };
    const storage = new RedisThrottlerStorage(client as never);

    await expect(storage.increment('tracker', 60_000, 10, 0, 'default')).rejects.toThrow(
      'Redis returned an invalid throttler storage response.',
    );
  });

  it('keeps counting in memory when Redis is unreachable instead of failing the request', async () => {
    const client = {
      eval: vi.fn().mockRejectedValue(new Error('connection closed')),
      isOpen: false,
      quit: vi.fn(),
    };
    const storage = new RedisThrottlerStorage(client as never);

    const first = await storage.increment('198.51.100.7:/x', 60_000, 2, 0, 'default');
    const second = await storage.increment('198.51.100.7:/x', 60_000, 2, 0, 'default');
    const third = await storage.increment('198.51.100.7:/x', 60_000, 2, 0, 'default');

    expect([first.totalHits, second.totalHits, third.totalHits]).toEqual([1, 2, 3]);
    expect(third.isBlocked).toBe(true);
  });
});
