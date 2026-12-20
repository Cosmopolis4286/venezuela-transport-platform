import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module.js';
import { IdentityModule } from '../identity/identity.module.js';
import { OrganizationsModule } from '../organizations/organizations.module.js';
import { TripClosuresController } from './trip-closures.controller.js';
import { TripClosuresService } from './trip-closures.service.js';

/** Cash closing of each trip and its discrepancies (ADR-186). */
@Module({
  imports: [IdentityModule, AuditModule, OrganizationsModule],
  controllers: [TripClosuresController],
  providers: [TripClosuresService],
})
export class TripClosuresModule {}
