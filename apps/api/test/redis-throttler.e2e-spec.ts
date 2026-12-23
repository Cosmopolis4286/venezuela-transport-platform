import { randomUUID } from 'node:crypto';
import { RedisThrottlerStorage } from '../src/common/rate-limit/redis-throttler.storage.js';

describe('RedisThrottlerStorage (Redis integration)', () => {
  it('shares an atomic request budget across independent Redis connections', async () => {
    const url = process.env.REDIS_URL;
    if (!url) {
      throw new Error('REDIS_URL is required for the Redis integration test.');
    }

    const [first, second] = await Promise.all([
      RedisThrottlerStorage.connect(url),
      RedisThrottlerStorage.connect(url),
    ]);

    try {
      const tracker = `integration:${randomUUID()}`;
      const attempts = await Promise.all(
        Array.from({ length: 6 }, (_, index) =>
          (index % 2 === 0 ? first : second).increment(tracker, 2_000, 5, 0, 'e2e'),
        ),
      );

      expect(attempts.filter((attempt) => !attempt.isBlocked)).toHaveLength(5);
      expect(attempts.filter((attempt) => attempt.isBlocked)).toHaveLength(1);
      expect(attempts.find((attempt) => attempt.isBlocked)?.totalHits).toBe(6);
    } finally {
      await Promise.all([first.onApplicationShutdown(), second.onApplicationShutdown()]);
    }
  });
});
