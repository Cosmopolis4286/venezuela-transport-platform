import {
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from '@nestjs/common';
import { AppConfigService } from '../../config/app-config.service.js';
import { SearchAlertsService } from './search-alerts.service.js';

/** How often the waiting searches are looked at again. */
const SWEEP_EVERY_MS = 15 * 60_000;

/**
 * Periodic look at the searches passengers asked to follow (ADR-177). Each alert is marked before
 * it is sent, so several API instances can run it at once without telling anyone twice.
 */
@Injectable()
export class SearchAlertsSweepService implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(SearchAlertsSweepService.name);
  private timer: NodeJS.Timeout | undefined;

  constructor(
    private readonly config: AppConfigService,
    private readonly alerts: SearchAlertsService,
  ) {}

  onApplicationBootstrap(): void {
    // Tests call SearchAlertsService.sweep() themselves.
    if (this.config.get('NODE_ENV') === 'test') return;
    this.timer = setInterval(() => {
      this.alerts
        .sweep()
        .catch((error: unknown) =>
          this.logger.error(`Search alerts sweep failed: ${(error as Error).message}`),
        );
    }, SWEEP_EVERY_MS);
    this.timer.unref();
  }

  onApplicationShutdown(): void {
    clearInterval(this.timer);
  }
}
