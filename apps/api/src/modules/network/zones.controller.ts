import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { OfficialFare, OfficialFareViolation, OperatingZone } from '@vtp/shared-types';
import { CurrentAuth, Public, ReqMeta } from '../identity/auth.decorators.js';
import { RequirePlatformPermission } from '../identity/platform-role.guard.js';
import type { Authenticated, RequestMeta } from '../identity/sessions.service.js';
import { OperatingZoneDto, SetOfficialFareDto, UpdateOperatingZoneDto } from './network.dto.js';
import { OfficialFaresService } from './official-fares.service.js';
import { ZonesService } from './zones.service.js';

/** Cities and regions where the platform sells (or will soon). */
@ApiTags('network')
@Controller({ path: 'zones', version: '1' })
export class ZonesController {
  constructor(private readonly zones: ZonesService) {}

  @Public()
  @Get()
  list(): Promise<OperatingZone[]> {
    return this.zones.list();
  }
}

/** Only admins open, pause or reconfigure a zone: it decides where money is taken. */
@ApiTags('admin')
@ApiBearerAuth()
@RequirePlatformPermission('zones.manage')
@Controller({ path: 'admin/zones', version: '1' })
export class AdminZonesController {
  constructor(private readonly zones: ZonesService) {}

  // Reviewers curate stops and pick their zone.
  @RequirePlatformPermission('network.view')
  @Get()
  list(): Promise<OperatingZone[]> {
    return this.zones.list(true);
  }

  @Post()
  create(
    @Body() body: OperatingZoneDto,
    @CurrentAuth() auth: Authenticated,
    @ReqMeta() meta: RequestMeta,
  ): Promise<OperatingZone> {
    return this.zones.create(body, auth, meta);
  }

  @Patch(':zoneId')
  update(
    @Param('zoneId', ParseUUIDPipe) zoneId: string,
    @Body() body: UpdateOperatingZoneDto,
    @CurrentAuth() auth: Authenticated,
    @ReqMeta() meta: RequestMeta,
  ): Promise<OperatingZone> {
    return this.zones.update(zoneId, body, auth, meta);
  }
}

/** Official fares (ADR-060): platform staff set the municipality's fare of each stretch. */
@ApiTags('admin')
@ApiBearerAuth()
@RequirePlatformPermission('zones.manage')
@Controller({ path: 'admin/official-fares', version: '1' })
export class AdminOfficialFaresController {
  constructor(private readonly fares: OfficialFaresService) {}

  @Get()
  @RequirePlatformPermission('network.view')
  list(): Promise<OfficialFare[]> {
    return this.fares.list();
  }

  /** Lines charging more than the official fare right now. */
  @Get('above')
  @RequirePlatformPermission('network.view')
  above(): Promise<OfficialFareViolation[]> {
    return this.fares.above();
  }

  @Put()
  set(
    @Body() body: SetOfficialFareDto,
    @CurrentAuth() auth: Authenticated,
    @ReqMeta() meta: RequestMeta,
  ): Promise<OfficialFare> {
    return this.fares.set(body, auth, meta);
  }

  @Delete(':fareId')
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(
    @Param('fareId', ParseUUIDPipe) fareId: string,
    @CurrentAuth() auth: Authenticated,
    @ReqMeta() meta: RequestMeta,
  ): Promise<void> {
    await this.fares.remove(fareId, auth, meta);
  }
}
