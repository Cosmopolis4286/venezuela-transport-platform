import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module.js';
import { IdentityModule } from '../identity/identity.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { SettlementsModule } from '../settlements/settlements.module.js';
import { AdminDriverLevelsController, DriverLevelsController } from './driver-levels.controller.js';
import { DriverLevelsService } from './driver-levels.service.js';

/** Levels for the independent drivers (ADR-075). */
@Module({
  imports: [IdentityModule, AuditModule, SettlementsModule, NotificationsModule],
  controllers: [DriverLevelsController, AdminDriverLevelsController],
  providers: [DriverLevelsService],
  exports: [DriverLevelsService],
})
export class DriverLevelsModule {}
