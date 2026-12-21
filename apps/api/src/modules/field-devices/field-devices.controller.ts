import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { FieldDevice } from '@vtp/shared-types';
import { CurrentAuth, ReqMeta } from '../identity/auth.decorators.js';
import type { Authenticated, RequestMeta } from '../identity/sessions.service.js';
import {
  CurrentOrganization,
  RequireOrganizationAccess,
  type OrganizationAccess,
} from '../organizations/organization-access.js';
import { DecideFieldDeviceDto } from './field-devices.dto.js';
import { FieldDevicesService } from './field-devices.service.js';

/** The phones that scan tickets for the organization, and who approves them (ADR-192). */
@ApiTags('field-devices')
@ApiBearerAuth()
@Controller({ path: 'organizations/:organizationId/field-devices', version: '1' })
export class FieldDevicesController {
  constructor(private readonly devices: FieldDevicesService) {}

  @Get()
  @RequireOrganizationAccess('members.manage')
  list(@CurrentOrganization() access: OrganizationAccess): Promise<FieldDevice[]> {
    return this.devices.list(access);
  }

  @Post(':deviceId/decision')
  @HttpCode(HttpStatus.OK)
  @RequireOrganizationAccess('members.manage')
  decide(
    @CurrentOrganization() access: OrganizationAccess,
    @Param('deviceId', ParseUUIDPipe) deviceId: string,
    @Body() body: DecideFieldDeviceDto,
    @CurrentAuth() auth: Authenticated,
    @ReqMeta() meta: RequestMeta,
  ): Promise<FieldDevice> {
    return this.devices.decide(access, deviceId, body.decision, auth, meta);
  }
}
