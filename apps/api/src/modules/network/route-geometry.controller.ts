import {
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Put,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiConsumes, ApiTags } from '@nestjs/swagger';
import {
  ROUTE_GEOMETRY_MAX_BYTES,
  type RouteGeometry,
  type RouteDayStatus,
} from '@vtp/shared-types';
import { CurrentAuth, Public, ReqMeta } from '../identity/auth.decorators.js';
import type { Authenticated, RequestMeta } from '../identity/sessions.service.js';
import {
  CurrentOrganization,
  RequireOrganizationAccess,
  type OrganizationAccess,
} from '../organizations/organization-access.js';
import { RouteGeometryService } from './route-geometry.service.js';
import { RouteStatusService } from './route-status.service.js';

/** The line a route follows on the map, loaded by the company from a GPX or GeoJSON file. */
@ApiTags('network')
@ApiBearerAuth()
@Controller({ path: 'organizations/:organizationId/routes/:routeId/geometry', version: '1' })
export class RouteGeometryController {
  constructor(private readonly geometry: RouteGeometryService) {}

  @Get()
  @RequireOrganizationAccess()
  get(
    @CurrentOrganization() access: OrganizationAccess,
    @Param('routeId', ParseUUIDPipe) routeId: string,
  ): Promise<RouteGeometry> {
    return this.geometry.of(access, routeId);
  }

  /** Multipart with one `file` (GPX or GeoJSON); replaces the current track. */
  @Put()
  @RequireOrganizationAccess('routes.manage')
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: ROUTE_GEOMETRY_MAX_BYTES, files: 1, fields: 0, parts: 2 },
    }),
  )
  set(
    @CurrentOrganization() access: OrganizationAccess,
    @Param('routeId', ParseUUIDPipe) routeId: string,
    @UploadedFile() file: { buffer: Buffer } | undefined,
    @CurrentAuth() auth: Authenticated,
    @ReqMeta() meta: RequestMeta,
  ): Promise<RouteGeometry> {
    return this.geometry.set(access, routeId, file, auth, meta);
  }

  @Delete()
  @RequireOrganizationAccess('routes.manage')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(
    @CurrentOrganization() access: OrganizationAccess,
    @Param('routeId', ParseUUIDPipe) routeId: string,
    @CurrentAuth() auth: Authenticated,
    @ReqMeta() meta: RequestMeta,
  ): Promise<void> {
    return this.geometry.remove(access, routeId, auth, meta);
  }
}

/** Public: the line of a published route, for the maps of the apps. */
@ApiTags('network')
@Controller({ path: 'catalog/routes/:routeId/geometry', version: '1' })
export class PublicRouteGeometryController {
  constructor(private readonly geometry: RouteGeometryService) {}

  @Public()
  @Get()
  @Header('Cache-Control', 'public, max-age=300')
  get(@Param('routeId', ParseUUIDPipe) routeId: string): Promise<RouteGeometry> {
    return this.geometry.publicOf(routeId);
  }
}

/** Public: is this route running today? (ADR-309) */
@ApiTags('network')
@Controller({ path: 'catalog/routes/:routeId/status', version: '1' })
export class PublicRouteStatusController {
  constructor(private readonly status: RouteStatusService) {}

  @Public()
  @Get()
  @Header('Cache-Control', 'public, max-age=30')
  get(@Param('routeId', ParseUUIDPipe) routeId: string): Promise<RouteDayStatus> {
    return this.status.of(routeId);
  }
}
