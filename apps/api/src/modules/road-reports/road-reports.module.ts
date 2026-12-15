import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module.js';
import { IdentityModule } from '../identity/identity.module.js';
import { AdminRoadReportsController, RoadReportsController } from './road-reports.controller.js';
import { RoadReportsService } from './road-reports.service.js';

/** Reports about the state of the road and the service, with moderation (ADR-128). */
@Module({
  imports: [IdentityModule, AuditModule],
  controllers: [RoadReportsController, AdminRoadReportsController],
  providers: [RoadReportsService],
})
export class RoadReportsModule {}
