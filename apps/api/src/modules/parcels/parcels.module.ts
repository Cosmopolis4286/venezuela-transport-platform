import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module.js';
import { BookingsModule } from '../bookings/bookings.module.js';
import { IdentityModule } from '../identity/identity.module.js';
import { OrganizationsModule } from '../organizations/organizations.module.js';
import {
  DriverParcelsController,
  ParcelsController,
  ParcelTrackingController,
} from './parcels.controller.js';
import { ParcelsService } from './parcels.service.js';

/** Parcels (encomiendas) carried on the operators' routes (ADR-126). */
@Module({
  imports: [IdentityModule, AuditModule, OrganizationsModule, BookingsModule],
  controllers: [ParcelsController, ParcelTrackingController, DriverParcelsController],
  providers: [ParcelsService],
})
export class ParcelsModule {}
