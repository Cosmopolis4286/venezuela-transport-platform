import {
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from '@nestjs/common';
import { AppConfigService } from '../../config/app-config.service.js';
import { PaymentsService } from './payments.service.js';

/** How often expired holds are cleaned up. */
const SWEEP_EVERY_MS = 60_000;

/**
 * Periodic cleanup of holds that ran out (ADR-158). Seat counts already ignore them, so nothing
 * waits for this; it keeps the data honest (status `expired`, payments cancelled, pack and
 * booking lists and reports) when nobody happens to open the booking. Idempotent, so several API
 * instances can run it at once.
 */
@Injectable()
export class HoldsSweepService implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(HoldsSweepService.name);
  private timer: NodeJS.Timeout | undefined;

  constructor(
    private readonly config: AppConfigService,
    private readonly payments: PaymentsService,
  ) {}

  onApplicationBootstrap(): void {
    // Tests call sweep() themselves.
    if (this.config.get('NODE_ENV') === 'test') return;
    this.timer = setInterval(() => {
      this.sweep().catch((error: unknown) =>
        this.logger.error(`Expired holds sweep failed: ${(error as Error).message}`),
      );
    }, SWEEP_EVERY_MS);
    this.timer.unref();
  }

  onApplicationShutdown(): void {
    clearInterval(this.timer);
  }

  /** Returns how many holds were released. */
  async sweep(): Promise<number> {
    return (await this.payments.sweepExpired()).holds;
  }
}
