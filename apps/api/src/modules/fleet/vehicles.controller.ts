import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseEnumPipe,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
  Res,
  StreamableFile,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiBody, ApiConsumes, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import {
  VEHICLE_DOCUMENT_KINDS,
  type FleetSummary,
  type FleetVehicle,
  type OutOfServiceReport,
  type VehicleImportResult,
  type VehicleAvailabilityEntry,
  type VehicleDocumentKind,
} from '@vtp/shared-types';
import { CurrentAuth, ReqMeta } from '../identity/auth.decorators.js';
import type { Authenticated, RequestMeta } from '../identity/sessions.service.js';
import {
  CurrentOrganization,
  RequireOrganizationAccess,
  type OrganizationAccess,
} from '../organizations/organization-access.js';
import {
  SetVehicleAvailabilityDto,
  OutOfServiceQueryDto,
  UpdateVehicleDto,
  VehicleImportDto,
  VehicleListQueryDto,
  VehicleDocumentDto,
  VehicleDto,
} from './fleet.dto.js';
import { VehiclesService, type DocumentUpload } from './vehicles.service.js';

/** Taxi and moto lines need a valid RCV policy to take rides (ADR-072). */
const needsPolicy = (access: OrganizationAccess) =>
  access.organization.type === 'taxi_line' || access.organization.type === 'moto_line';

/** Buses and cars of an operator. Any member can read them; `fleet.manage` edits them. */
@ApiTags('fleet')
@ApiBearerAuth()
@Controller({ path: 'organizations/:organizationId/vehicles', version: '1' })
export class VehiclesController {
  constructor(private readonly vehicles: VehiclesService) {}

  @Get()
  @RequireOrganizationAccess()
  list(
    @CurrentOrganization() access: OrganizationAccess,
    @Query() query: VehicleListQueryDto,
  ): Promise<FleetVehicle[]> {
    return this.vehicles.search(access.organization.id, needsPolicy(access), query);
  }

  /** Counters of the fleet page (ADR-195). Declared before `:vehicleId` so it is not read as an id. */
  @Get('summary')
  @RequireOrganizationAccess()
  summary(@CurrentOrganization() access: OrganizationAccess): Promise<FleetSummary> {
    return this.vehicles.summary(access.organization.id, needsPolicy(access));
  }

  /** Days out of service per vehicle in a month (ADR-196). */
  @Get('out-of-service')
  @RequireOrganizationAccess('operations.dispatch')
  outOfService(
    @CurrentOrganization() access: OrganizationAccess,
    @Query() query: OutOfServiceQueryDto,
  ): Promise<OutOfServiceReport> {
    return this.vehicles.outOfService(access.organization.id, query.month);
  }

  /** Registers many vehicles at once; each line succeeds or is reported on its own (ADR-196). */
  @Post('import')
  @RequireOrganizationAccess('fleet.manage')
  importMany(
    @CurrentOrganization() access: OrganizationAccess,
    @Body() body: VehicleImportDto,
    @CurrentAuth() auth: Authenticated,
    @ReqMeta() meta: RequestMeta,
  ): Promise<VehicleImportResult> {
    return this.vehicles.importMany(access, body.rows, auth, meta);
  }

  @Get(':vehicleId')
  @RequireOrganizationAccess()
  detail(
    @CurrentOrganization() access: OrganizationAccess,
    @Param('vehicleId', ParseUUIDPipe) vehicleId: string,
  ): Promise<FleetVehicle> {
    return this.vehicles.detail(access.organization.id, vehicleId);
  }

  @Post()
  @RequireOrganizationAccess('fleet.manage')
  create(
    @CurrentOrganization() access: OrganizationAccess,
    @Body() body: VehicleDto,
    @CurrentAuth() auth: Authenticated,
    @ReqMeta() meta: RequestMeta,
  ): Promise<FleetVehicle> {
    return this.vehicles.create(access, body, auth, meta);
  }

  @Patch(':vehicleId')
  @RequireOrganizationAccess('fleet.manage')
  update(
    @CurrentOrganization() access: OrganizationAccess,
    @Param('vehicleId', ParseUUIDPipe) vehicleId: string,
    @Body() body: UpdateVehicleDto,
    @CurrentAuth() auth: Authenticated,
    @ReqMeta() meta: RequestMeta,
  ): Promise<FleetVehicle> {
    return this.vehicles.update(access, vehicleId, body, auth, meta);
  }

  /** The dispatcher marks a vehicle broken down, in maintenance or available again (ADR-146). */
  @Put(':vehicleId/availability')
  @RequireOrganizationAccess('operations.dispatch')
  setAvailability(
    @CurrentOrganization() access: OrganizationAccess,
    @Param('vehicleId', ParseUUIDPipe) vehicleId: string,
    @Body() body: SetVehicleAvailabilityDto,
    @CurrentAuth() auth: Authenticated,
    @ReqMeta() meta: RequestMeta,
  ): Promise<FleetVehicle> {
    return this.vehicles.setAvailability(access, vehicleId, body, auth, meta);
  }

  @Get(':vehicleId/availability')
  @RequireOrganizationAccess('operations.dispatch')
  availability(
    @CurrentOrganization() access: OrganizationAccess,
    @Param('vehicleId', ParseUUIDPipe) vehicleId: string,
  ): Promise<VehicleAvailabilityEntry[]> {
    return this.vehicles.availabilityHistory(access.organization.id, vehicleId);
  }

  @Put(':vehicleId/documents/:kind')
  @RequireOrganizationAccess('fleet.manage')
  setDocument(
    @CurrentOrganization() access: OrganizationAccess,
    @Param('vehicleId', ParseUUIDPipe) vehicleId: string,
    @Param('kind', new ParseEnumPipe(Object.fromEntries(VEHICLE_DOCUMENT_KINDS.map((k) => [k, k]))))
    kind: VehicleDocumentKind,
    @Body() body: VehicleDocumentDto,
    @CurrentAuth() auth: Authenticated,
    @ReqMeta() meta: RequestMeta,
  ): Promise<FleetVehicle> {
    return this.vehicles.setDocument(access, vehicleId, kind, body, auth, meta);
  }

  /** The scan or photo of the paper (multipart field `file`: JPG, PNG or PDF), ADR-161. */
  @Put(':vehicleId/documents/:kind/file')
  @RequireOrganizationAccess('fleet.manage')
  @UseInterceptors(FileInterceptor('file'))
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['file'],
      properties: { file: { type: 'string', format: 'binary' } },
    },
  })
  attachDocumentFile(
    @CurrentOrganization() access: OrganizationAccess,
    @Param('vehicleId', ParseUUIDPipe) vehicleId: string,
    @Param('kind', new ParseEnumPipe(Object.fromEntries(VEHICLE_DOCUMENT_KINDS.map((k) => [k, k]))))
    kind: VehicleDocumentKind,
    @UploadedFile() file: DocumentUpload | undefined,
    @CurrentAuth() auth: Authenticated,
    @ReqMeta() meta: RequestMeta,
  ): Promise<FleetVehicle> {
    return this.vehicles.attachDocumentFile(access, vehicleId, kind, file, auth, meta);
  }

  /** Any member can open it (they already read the paper's number and date). */
  @Get(':vehicleId/documents/:kind/file')
  @RequireOrganizationAccess()
  async documentFile(
    @CurrentOrganization() access: OrganizationAccess,
    @Param('vehicleId', ParseUUIDPipe) vehicleId: string,
    @Param('kind', new ParseEnumPipe(Object.fromEntries(VEHICLE_DOCUMENT_KINDS.map((k) => [k, k]))))
    kind: VehicleDocumentKind,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const file = await this.vehicles.documentFile(access.organization.id, vehicleId, kind);
    res.set({
      'Content-Type': file.contentType,
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
      'Content-Disposition': 'inline',
    });
    return new StreamableFile(file.stream);
  }

  @Delete(':vehicleId/documents/:kind')
  @RequireOrganizationAccess('fleet.manage')
  removeDocument(
    @CurrentOrganization() access: OrganizationAccess,
    @Param('vehicleId', ParseUUIDPipe) vehicleId: string,
    @Param('kind', new ParseEnumPipe(Object.fromEntries(VEHICLE_DOCUMENT_KINDS.map((k) => [k, k]))))
    kind: VehicleDocumentKind,
    @CurrentAuth() auth: Authenticated,
    @ReqMeta() meta: RequestMeta,
  ): Promise<FleetVehicle> {
    return this.vehicles.removeDocument(access, vehicleId, kind, auth, meta);
  }
}
