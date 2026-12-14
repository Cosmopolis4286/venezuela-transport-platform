import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module.js';
import { IdentityModule } from '../identity/identity.module.js';
import { OrganizationsModule } from '../organizations/organizations.module.js';
import { ParcelsController, ParcelTrackingController } from './parcels.controller.js';
import { ParcelsService } from './parcels.service.js';

/** Parcels (encomiendas) carried on the operators' routes (ADR-126). */
@Module({
  imports: [IdentityModule, AuditModule, OrganizationsModule],
  controllers: [ParcelsController, ParcelTrackingController],
  providers: [ParcelsService],
})
export class ParcelsModule {}
