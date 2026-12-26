import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module.js';
import { IdentityModule } from '../identity/identity.module.js';
import { ReportsModule } from '../reports/reports.module.js';
import { GoalsController } from './goals.controller.js';
import { GoalsDigestService } from './goals-digest.service.js';
import { GoalsService } from './goals.service.js';

/** The platform's goals and how close they are (ADR-303). */
@Module({
  imports: [IdentityModule, AuditModule, ReportsModule],
  controllers: [GoalsController],
  providers: [GoalsService, GoalsDigestService],
})
export class GoalsModule {}
