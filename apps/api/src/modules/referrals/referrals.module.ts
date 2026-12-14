import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module.js';
import { IdentityModule } from '../identity/identity.module.js';
import { AdminReferralsController, ReferralsController } from './referrals.controller.js';
import { ReferralsService } from './referrals.service.js';

/** Invitation codes and the service-fee waivers they earn (ADR-113). */
@Module({
  imports: [IdentityModule, AuditModule],
  controllers: [ReferralsController, AdminReferralsController],
  providers: [ReferralsService],
  exports: [ReferralsService],
})
export class ReferralsModule {}
