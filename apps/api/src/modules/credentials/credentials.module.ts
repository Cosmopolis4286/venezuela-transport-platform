import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module.js';
import { IdentityModule } from '../identity/identity.module.js';
import { OrganizationsModule } from '../organizations/organizations.module.js';
import {
  AdminCredentialsController,
  MyCredentialsController,
  OrganizationCredentialsController,
  VehicleCodesController,
} from './credentials.controller.js';
import { TerminalLinksModule } from '../terminal-links/terminal-links.module.js';
import { CredentialsService } from './credentials.service.js';
import { InspectionPhotosService } from './inspection-photos.service.js';
import { VehicleCodesService } from './vehicle-codes.service.js';

/** Staff QR credentials (ADR-087): identity and standing, never permission. */
@Module({
  imports: [IdentityModule, OrganizationsModule, AuditModule, TerminalLinksModule],
  controllers: [
    MyCredentialsController,
    OrganizationCredentialsController,
    VehicleCodesController,
    AdminCredentialsController,
  ],
  providers: [CredentialsService, VehicleCodesService, InspectionPhotosService],
})
export class CredentialsModule {}
