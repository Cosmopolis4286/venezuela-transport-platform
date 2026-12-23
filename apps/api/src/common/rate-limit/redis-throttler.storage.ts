import { createHash } from 'node:crypto';
import { Logger, type OnApplicationShutdown } from '@nestjs/common';
import { createClient } from '@redis/client';
import { ThrottlerStorageService, type ThrottlerStorage } from '@nestjs/throttler';

/** What `ThrottlerStorage.increment` returns (the package does not export the type). */
interface ThrottlerStorageRecord {
  totalHits: number;
  timeToExpire: number;
  isBlocked: boolean;
  timeToBlockExpire: number;
}

/** The part of the Redis client this storage uses (also what the unit tests fake). */
export interface RedisClient {
  readonly isOpen: boolean;
  eval(script: string, options: { keys: string[]; arguments: string[] }): Promise<unknown>;
  quit(): Promise<unknown>;
}

const INCREMENT_SCRIPT = `
local nowParts = redis.call('TIME')
local now = (tonumber(nowParts[1]) * 1000) + math.floor(tonumber(nowParts[2]) / 1000)
local ttl = tonumber(ARGV[1])
local limit = tonumber(ARGV[2])
local blockDuration = tonumber(ARGV[3])
local hitsKey = KEYS[1]
local blockKey = KEYS[2]
local sequenceKey = KEYS[3]
local windowKey = KEYS[4]

local blockTtl = redis.call('PTTL', blockKey)
local windowTtl = redis.call('PTTL', windowKey)
if blockTtl > 0 then
  return { redis.call('ZCARD', hitsKey), math.max(windowTtl, 0), 1, blockTtl }
end

redis.call('ZREMRANGEBYSCORE', hitsKey, '-inf', now - ttl)
local count = redis.call('ZCARD', hitsKey)
if windowTtl < 0 then
  redis.call('SET', windowKey, '1', 'PX', ttl)
  windowTtl = ttl
end

if blockDuration <= 0 and count >= limit then
  local earliest = redis.call('ZRANGE', hitsKey, 0, 0, 'WITHSCORES')
  local wait = ttl
  if #earliest >= 2 then
    wait = math.max(0, tonumber(earliest[2]) + ttl - now)
  end
  return { count + 1, windowTtl, 1, wait }
end

local sequence = redis.call('INCR', sequenceKey)
redis.call('PEXPIRE', sequenceKey, math.max(ttl, blockDuration))
redis.call('ZADD', hitsKey, now, tostring(now) .. ':' .. tostring(sequence))
count = count + 1
redis.call('PEXPIRE', hitsKey, ttl)

if blockDuration > 0 and count > limit then
  redis.call('SET', blockKey, '1', 'PX', blockDuration)
  redis.call('PEXPIRE', hitsKey, blockDuration)
  redis.call('PEXPIRE', windowKey, blockDuration)
  return { count, blockDuration, 1, blockDuration }
end

return { count, math.max(redis.call('PTTL', windowKey), 0), 0, 0 }
`;

export class RedisThrottlerStorage implements ThrottlerStorage, OnApplicationShutdown {
  private readonly logger = new Logger(RedisThrottlerStorage.name);
  private lastFallbackLog = 0;

  /**
   * `fallback` counts in this instance's memory while Redis is unreachable: limits stay on
   * (per instance) and the API keeps answering, instead of every request failing with a 500.
   */
  constructor(
    private readonly client: RedisClient,
    private readonly fallback: ThrottlerStorage = new ThrottlerStorageService(),
  ) {}

  static async connect(url: string): Promise<RedisThrottlerStorage> {
    const client = createClient({
      url,
      disableOfflineQueue: true,
      socket: {
        connectTimeout: 5_000,
        // Never give up: after a Redis restart the client must find it again by itself.
        reconnectStrategy: (retries) => Math.min(retries * 250, 2_000),
      },
    });
    const logger = new Logger(RedisThrottlerStorage.name);
    client.on('error', (error) => logger.error(`Redis connection error: ${error.message}`));
    await client.connect();
    logger.log('Distributed rate limiting connected to Redis.');
    return new RedisThrottlerStorage(client as unknown as RedisClient);
  }

  async increment(
    key: string,
    ttl: number,
    limit: number,
    blockDuration: number,
    throttlerName: string,
  ): Promise<ThrottlerStorageRecord> {
    const digest = createHash('sha256').update(key).digest('hex');
    const prefix = `vtp:rate-limit:v1:${throttlerName}:{${digest}}`;
    let result: number[];
    try {
      result = (await this.client.eval(INCREMENT_SCRIPT, {
        keys: [`${prefix}:hits`, `${prefix}:blocked`, `${prefix}:sequence`, `${prefix}:window`],
        arguments: [String(ttl), String(limit), String(blockDuration)],
      })) as number[];
    } catch (error) {
      const now = Date.now();
      if (now - this.lastFallbackLog > 60_000) {
        this.lastFallbackLog = now;
        this.logger.error(
          `Redis unavailable (${(error as Error).message}); counting rate limits in memory until it returns.`,
        );
      }
      return this.fallback.increment(key, ttl, limit, blockDuration, throttlerName);
    }

    if (!Array.isArray(result) || result.length !== 4) {
      throw new Error('Redis returned an invalid throttler storage response.');
    }

    const [totalHits = 0, timeToExpireMs = 0, blocked = 0, timeToBlockExpireMs = 0] =
      result.map(Number);
    return {
      totalHits,
      timeToExpire: Math.ceil(Math.max(0, timeToExpireMs) / 1000),
      isBlocked: blocked === 1,
      timeToBlockExpire: Math.ceil(Math.max(0, timeToBlockExpireMs) / 1000),
    };
  }

  async onApplicationShutdown(): Promise<void> {
    if (this.client.isOpen) {
      await this.client.quit();
    }
  }
}
