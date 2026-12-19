import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module.js';
import { PlatformRolesController } from './platform-roles.controller.js';
import { PlatformRolesService } from './platform-roles.service.js';

@Module({
  imports: [AuditModule],
  controllers: [PlatformRolesController],
  providers: [PlatformRolesService],
})
export class PlatformRolesModule {}
