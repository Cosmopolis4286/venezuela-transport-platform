import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module.js';
import { IdentityModule } from '../identity/identity.module.js';
import { AdminTourismController, TourismController } from './tourism.controller.js';
import { TourismService } from './tourism.service.js';

/** Tourism packages, experiences and places (ADR-116). */
@Module({
  imports: [IdentityModule, AuditModule],
  controllers: [TourismController, AdminTourismController],
  providers: [TourismService],
})
export class TourismModule {}
