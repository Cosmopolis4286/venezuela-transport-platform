import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module.js';
import { IdentityModule } from '../identity/identity.module.js';
import { OrganizationsModule } from '../organizations/organizations.module.js';
import { TerminalLinksController } from './terminal-links.controller.js';
import { TerminalLinksService } from './terminal-links.service.js';

/** Lines operating at terminals (ADR-091): who may read whose QR codes across organizations. */
@Module({
  imports: [IdentityModule, OrganizationsModule, AuditModule],
  controllers: [TerminalLinksController],
  providers: [TerminalLinksService],
  exports: [TerminalLinksService],
})
export class TerminalLinksModule {}
