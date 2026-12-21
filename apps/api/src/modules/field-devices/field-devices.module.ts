import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module.js';
import { IdentityModule } from '../identity/identity.module.js';
import { OrganizationsModule } from '../organizations/organizations.module.js';
import { FieldDevicesController } from './field-devices.controller.js';
import { FieldDevicesService } from './field-devices.service.js';

@Module({
  imports: [IdentityModule, AuditModule, OrganizationsModule],
  controllers: [FieldDevicesController],
  providers: [FieldDevicesService],
  exports: [FieldDevicesService],
})
export class FieldDevicesModule {}
