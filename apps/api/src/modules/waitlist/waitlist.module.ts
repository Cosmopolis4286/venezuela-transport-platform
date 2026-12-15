import { Module } from '@nestjs/common';
import { IdentityModule } from '../identity/identity.module.js';
import { WaitlistController } from './waitlist.controller.js';
import { WaitlistService } from './waitlist.service.js';

/** Passengers waiting for a route to run again (ADR-128). */
@Module({
  imports: [IdentityModule],
  controllers: [WaitlistController],
  providers: [WaitlistService],
  exports: [WaitlistService],
})
export class WaitlistModule {}
