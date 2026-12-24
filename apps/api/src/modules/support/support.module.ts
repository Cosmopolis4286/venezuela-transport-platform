import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module.js';
import { IdentityModule } from '../identity/identity.module.js';
import { SupportController } from './support.controller.js';
import {
  AdminSupportTicketsController,
  MySupportTicketsController,
} from './support-tickets.controller.js';
import { SupportTicketsService } from './support-tickets.service.js';

/** Support contact for the web and the apps (`SUPPORT_WHATSAPP`) and support requests (ADR-237). */
@Module({
  imports: [IdentityModule, AuditModule],
  controllers: [SupportController, MySupportTicketsController, AdminSupportTicketsController],
  providers: [SupportTicketsService],
})
export class SupportModule {}
