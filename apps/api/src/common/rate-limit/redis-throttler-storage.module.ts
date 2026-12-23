import { Global, Logger, Module } from '@nestjs/common';
import { AppConfigModule } from '../../config/config.module.js';
import { AppConfigService } from '../../config/app-config.service.js';
import { RedisThrottlerStorage } from './redis-throttler.storage.js';

export const REDIS_THROTTLER_STORAGE = Symbol('REDIS_THROTTLER_STORAGE');

@Global()
@Module({
  imports: [AppConfigModule],
  providers: [
    {
      provide: REDIS_THROTTLER_STORAGE,
      inject: [AppConfigService],
      useFactory: async (config: AppConfigService): Promise<RedisThrottlerStorage | null> => {
        const url = config.get('REDIS_URL');
        if (!url) {
          new Logger('RateLimit').warn(
            'REDIS_URL is not configured; rate limits are local to this API instance.',
          );
          return null;
        }
        try {
          return await RedisThrottlerStorage.connect(url);
        } catch (error) {
          // A Redis that is down at boot must not keep the whole API down.
          new Logger('RateLimit').error(
            `Cannot connect to Redis (${(error as Error).message}); rate limits are local to this API instance.`,
          );
          return null;
        }
      },
    },
  ],
  exports: [REDIS_THROTTLER_STORAGE],
})
export class RedisThrottlerStorageModule {}
