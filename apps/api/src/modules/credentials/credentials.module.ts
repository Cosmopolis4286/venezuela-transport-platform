import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module.js';
import { IdentityModule } from '../identity/identity.module.js';
import { OrganizationsModule } from '../organizations/organizations.module.js';
import {
  MyCredentialsController,
  OrganizationCredentialsController,
} from './credentials.controller.js';
import { CredentialsService } from './credentials.service.js';

/** Staff QR credentials (ADR-087): identity and standing, never permission. */
@Module({
  imports: [IdentityModule, OrganizationsModule, AuditModule],
  controllers: [MyCredentialsController, OrganizationCredentialsController],
  providers: [CredentialsService],
})
export class CredentialsModule {}
