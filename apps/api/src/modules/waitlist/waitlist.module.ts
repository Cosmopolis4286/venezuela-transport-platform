import { Module } from '@nestjs/common';
import { IdentityModule } from '../identity/identity.module.js';
import { NetworkModule } from '../network/network.module.js';
import { SearchAlertsController } from './search-alerts.controller.js';
import { SearchAlertsService } from './search-alerts.service.js';
import { SearchAlertsSweepService } from './search-alerts-sweep.service.js';
import { WaitlistController } from './waitlist.controller.js';
import { WaitlistService } from './waitlist.service.js';

/** Passengers waiting for a route to run again (ADR-131) or for departures on an empty search (ADR-177). */
@Module({
  imports: [IdentityModule, NetworkModule],
  controllers: [WaitlistController, SearchAlertsController],
  providers: [WaitlistService, SearchAlertsService, SearchAlertsSweepService],
  exports: [WaitlistService],
})
export class WaitlistModule {}
