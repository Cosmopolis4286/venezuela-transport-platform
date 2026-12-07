import { Module } from '@nestjs/common';
import { IdentityModule } from '../identity/identity.module.js';
import { DriverToolsController } from './driver-tools.controller.js';
import { DriverToolsService } from './driver-tools.service.js';

/** Expenses, profit and maintenance reminders for drivers (ADR-075). */
@Module({
  imports: [IdentityModule],
  controllers: [DriverToolsController],
  providers: [DriverToolsService],
  exports: [DriverToolsService],
})
export class DriverToolsModule {}
