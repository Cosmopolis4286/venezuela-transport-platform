import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { DriverParcel, Parcel, ParcelTracking } from '@vtp/shared-types';
import { AuthThrottle, CurrentAuth, Public, ReqMeta } from '../identity/auth.decorators.js';
import type { Authenticated, RequestMeta } from '../identity/sessions.service.js';
import {
  CurrentOrganization,
  RequireOrganizationAccess,
  type OrganizationAccess,
} from '../organizations/organization-access.js';
import {
  CreateParcelDto,
  ParcelDeliverDto,
  ParcelMoveDto,
  ParcelsQueryDto,
} from './parcels.dto.js';
import { ParcelsService } from './parcels.service.js';

/** Parcels an operator receives, moves and delivers (ADR-126). */
@ApiTags('parcels')
@ApiBearerAuth()
@RequireOrganizationAccess('parcels.handle')
@Controller({ path: 'organizations/:organizationId/parcels', version: '1' })
export class ParcelsController {
  constructor(private readonly parcels: ParcelsService) {}

  @Post()
  create(
    @CurrentOrganization() access: OrganizationAccess,
    @Body() body: CreateParcelDto,
    @CurrentAuth() auth: Authenticated,
    @ReqMeta() meta: RequestMeta,
  ): Promise<Parcel> {
    return this.parcels.create(access, body, auth, meta);
  }

  @Get()
  list(
    @CurrentOrganization() access: OrganizationAccess,
    @Query() query: ParcelsQueryDto,
  ): Promise<Parcel[]> {
    return this.parcels.list(access, query.status);
  }

  @Post(':parcelId/move')
  @HttpCode(HttpStatus.OK)
  move(
    @CurrentOrganization() access: OrganizationAccess,
    @Param('parcelId', ParseUUIDPipe) parcelId: string,
    @Body() body: ParcelMoveDto,
    @CurrentAuth() auth: Authenticated,
    @ReqMeta() meta: RequestMeta,
  ): Promise<Parcel> {
    return this.parcels.move(access, parcelId, body, auth, meta);
  }

  @Post(':parcelId/collect')
  @HttpCode(HttpStatus.OK)
  collect(
    @CurrentOrganization() access: OrganizationAccess,
    @Param('parcelId', ParseUUIDPipe) parcelId: string,
    @CurrentAuth() auth: Authenticated,
    @ReqMeta() meta: RequestMeta,
  ): Promise<Parcel> {
    return this.parcels.collect(access, parcelId, auth, meta);
  }

  @Post(':parcelId/deliver')
  @HttpCode(HttpStatus.OK)
  deliver(
    @CurrentOrganization() access: OrganizationAccess,
    @Param('parcelId', ParseUUIDPipe) parcelId: string,
    @Body() body: ParcelDeliverDto,
    @CurrentAuth() auth: Authenticated,
    @ReqMeta() meta: RequestMeta,
  ): Promise<Parcel> {
    return this.parcels.deliver(access, parcelId, body.pin, auth, meta);
  }
}

/** The assigned driver sees only the cargo on their own trip. */
@ApiTags('dispatch')
@ApiBearerAuth()
@Controller({ path: 'me/driving', version: '1' })
export class DriverParcelsController {
  constructor(private readonly parcels: ParcelsService) {}

  @Get(':tripId/parcels')
  manifest(
    @CurrentAuth() auth: Authenticated,
    @Param('tripId', ParseUUIDPipe) tripId: string,
  ): Promise<DriverParcel[]> {
    return this.parcels.driverManifest(auth.user.id, tripId);
  }
}

/** Anyone with a tracking code sees where the parcel is. */
@ApiTags('parcels')
@Controller({ path: 'parcels', version: '1' })
export class ParcelTrackingController {
  constructor(private readonly parcels: ParcelsService) {}

  @Public()
  @AuthThrottle()
  @Get('track/:code')
  track(@Param('code') code: string): Promise<ParcelTracking> {
    return this.parcels.track(code);
  }
}
