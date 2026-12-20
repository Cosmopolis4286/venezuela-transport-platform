import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module.js';
import { IdentityModule } from '../identity/identity.module.js';
import { AdminHelpController, HelpController } from './help.controller.js';
import { HelpService } from './help.service.js';

/** Editable help center: questions, guides and news per audience and language (ADR-172). */
@Module({
  imports: [IdentityModule, AuditModule],
  controllers: [HelpController, AdminHelpController],
  providers: [HelpService],
})
export class HelpModule {}
