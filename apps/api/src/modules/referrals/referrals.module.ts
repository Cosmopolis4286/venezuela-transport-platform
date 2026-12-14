import { Module } from '@nestjs/common';
import { IdentityModule } from '../identity/identity.module.js';
import { ReferralsController } from './referrals.controller.js';
import { ReferralsService } from './referrals.service.js';

/** Invitation codes and the service-fee waivers they earn (ADR-112). */
@Module({
  imports: [IdentityModule],
  controllers: [ReferralsController],
  providers: [ReferralsService],
  exports: [ReferralsService],
})
export class ReferralsModule {}
