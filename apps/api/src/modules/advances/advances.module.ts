import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module.js';
import { DriverLevelsModule } from '../driver-levels/driver-levels.module.js';
import { IdentityModule } from '../identity/identity.module.js';
import { AdminAdvancesController, AdvancesController } from './advances.controller.js';
import { AdvancesService } from './advances.service.js';

/** Advances with a discount for independent drivers (ADR-311). */
@Module({
  imports: [IdentityModule, AuditModule, DriverLevelsModule],
  controllers: [AdvancesController, AdminAdvancesController],
  providers: [AdvancesService],
})
export class AdvancesModule {}
