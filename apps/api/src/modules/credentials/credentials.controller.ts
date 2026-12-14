import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Res,
  StreamableFile,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiBody, ApiConsumes, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import type {
  VehicleInspection,
  VehicleQr,
  VehicleVerification,
  IssuedStaffCredential,
  StaffCredential,
  StaffCredentialVerification,
} from '@vtp/shared-types';
import { CurrentAuth, ReqMeta } from '../identity/auth.decorators.js';
import type { Authenticated, RequestMeta } from '../identity/sessions.service.js';
import { RequirePlatformPermission } from '../identity/platform-role.guard.js';
import {
  CurrentOrganization,
  RequireOrganizationAccess,
  type OrganizationAccess,
} from '../organizations/organization-access.js';
import {
  IssueStaffCredentialDto,
  RevokeStaffCredentialDto,
  VerifyStaffCredentialDto,
  VerifyVehicleDto,
  RecordInspectionDto,
} from './credentials.dto.js';
import { CredentialsService } from './credentials.service.js';
import { InspectionPhotosService } from './inspection-photos.service.js';
import { VehicleCodesService } from './vehicle-codes.service.js';

interface Upload {
  buffer: Buffer;
  size: number;
}

/** The caller's own staff credential (ADR-087). */
@ApiTags('credentials')
@ApiBearerAuth()
@Controller({ path: 'me/credentials/staff', version: '1' })
export class MyCredentialsController {
  constructor(private readonly credentials: CredentialsService) {}

  @Get()
  mine(@CurrentAuth() auth: Authenticated): Promise<StaffCredential[]> {
    return this.credentials.mine(auth.user.id);
  }

  /** Issues or renews (the previous one stops working). The QR is shown only in this answer. */
  @Post()
  issue(
    @CurrentAuth() auth: Authenticated,
    @Body() body: IssueStaffCredentialDto,
    @ReqMeta() meta: RequestMeta,
  ): Promise<IssuedStaffCredential> {
    return this.credentials.issue(auth.user.id, body.organizationId, meta);
  }

  /** Lost phone: stops this credential at once. */
  @Post(':credentialId/revoke')
  @HttpCode(HttpStatus.NO_CONTENT)
  revoke(
    @CurrentAuth() auth: Authenticated,
    @Param('credentialId', ParseUUIDPipe) credentialId: string,
    @ReqMeta() meta: RequestMeta,
  ): Promise<void> {
    return this.credentials.revoke(
      credentialId,
      { userId: auth.user.id, own: true },
      undefined,
      meta,
    );
  }
}

/** Reading and managing the organization's staff credentials. Separate from the ticket routes. */
@ApiTags('credentials')
@ApiBearerAuth()
@Controller({ path: 'organizations/:organizationId/credentials/staff', version: '1' })
export class OrganizationCredentialsController {
  constructor(private readonly credentials: CredentialsService) {}

  @Post('verify')
  @HttpCode(HttpStatus.OK)
  @RequireOrganizationAccess('credentials.verify')
  verify(
    @CurrentOrganization() access: OrganizationAccess,
    @CurrentAuth() auth: Authenticated,
    @Body() body: VerifyStaffCredentialDto,
    @ReqMeta() meta: RequestMeta,
  ): Promise<StaffCredentialVerification> {
    return this.credentials.verify(access, body.qr, auth.user.id, meta);
  }

  @Get()
  @RequireOrganizationAccess('members.manage')
  list(@CurrentOrganization() access: OrganizationAccess) {
    return this.credentials.ofOrganization(access.organization.id);
  }

  @Post(':credentialId/revoke')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequireOrganizationAccess('members.manage')
  revoke(
    @CurrentOrganization() access: OrganizationAccess,
    @CurrentAuth() auth: Authenticated,
    @Param('credentialId', ParseUUIDPipe) credentialId: string,
    @Body() body: RevokeStaffCredentialDto,
    @ReqMeta() meta: RequestMeta,
  ): Promise<void> {
    return this.credentials.revoke(
      credentialId,
      { userId: auth.user.id, organizationId: access.organization.id, own: false },
      body.reason,
      meta,
    );
  }
}

/** Vehicle QR stickers (ADR-088): printed by the fleet manager, read by drivers and inspectors. */
@ApiTags('credentials')
@ApiBearerAuth()
@Controller({ path: 'organizations/:organizationId/credentials/vehicles', version: '1' })
export class VehicleCodesController {
  constructor(
    private readonly codes: VehicleCodesService,
    private readonly photos: InspectionPhotosService,
  ) {}

  @Post('verify')
  @HttpCode(HttpStatus.OK)
  @RequireOrganizationAccess('vehicles.verify')
  verify(
    @CurrentOrganization() access: OrganizationAccess,
    @CurrentAuth() auth: Authenticated,
    @Body() body: VerifyVehicleDto,
    @ReqMeta() meta: RequestMeta,
  ): Promise<VehicleVerification> {
    return this.codes.verify(access, body.qr, auth.user.id, meta);
  }

  @Get(':vehicleId')
  @RequireOrganizationAccess('fleet.manage')
  sticker(
    @CurrentOrganization() access: OrganizationAccess,
    @CurrentAuth() auth: Authenticated,
    @Param('vehicleId', ParseUUIDPipe) vehicleId: string,
    @ReqMeta() meta: RequestMeta,
  ): Promise<VehicleQr> {
    return this.codes.sticker(access, vehicleId, meta, auth.user.id);
  }

  @Post(':vehicleId/rotate')
  @RequireOrganizationAccess('fleet.manage')
  rotate(
    @CurrentOrganization() access: OrganizationAccess,
    @CurrentAuth() auth: Authenticated,
    @Param('vehicleId', ParseUUIDPipe) vehicleId: string,
    @ReqMeta() meta: RequestMeta,
  ): Promise<VehicleQr> {
    return this.codes.rotate(access, vehicleId, meta, auth.user.id);
  }

  /** Records an inspection after scanning the sticker (`vehicles.inspect`). */
  @Post('inspections')
  @RequireOrganizationAccess('vehicles.inspect')
  inspect(
    @CurrentOrganization() access: OrganizationAccess,
    @CurrentAuth() auth: Authenticated,
    @Body() body: RecordInspectionDto,
    @ReqMeta() meta: RequestMeta,
  ): Promise<VehicleInspection> {
    return this.codes.recordInspection(access, body, auth.user.id, meta);
  }

  /** A photo of the inspection just recorded (multipart field `file`, JPG or PNG; ADR-103). */
  @Post('inspections/:inspectionId/photos')
  @RequireOrganizationAccess('vehicles.inspect')
  @UseInterceptors(FileInterceptor('file'))
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['file'],
      properties: { file: { type: 'string', format: 'binary' } },
    },
  })
  addPhoto(
    @CurrentOrganization() access: OrganizationAccess,
    @CurrentAuth() auth: Authenticated,
    @Param('inspectionId', ParseUUIDPipe) inspectionId: string,
    @UploadedFile() file: Upload | undefined,
    @ReqMeta() meta: RequestMeta,
  ): Promise<{ id: string }> {
    return this.photos.add(access, inspectionId, auth.user.id, file, meta);
  }

  /** The image of one photo; sent to be shown, never cached. */
  @Get('inspections/:inspectionId/photos/:photoId')
  @RequireOrganizationAccess('vehicles.verify')
  async photo(
    @CurrentOrganization() access: OrganizationAccess,
    @Param('inspectionId', ParseUUIDPipe) inspectionId: string,
    @Param('photoId', ParseUUIDPipe) photoId: string,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const file = await this.photos.file(access, inspectionId, photoId);
    res.set({ 'Content-Type': file.contentType, 'Cache-Control': 'private, no-store' });
    return new StreamableFile(file.stream);
  }

  /** The vehicle's inspections, for whoever manages the fleet or reads stickers. */
  @Get(':vehicleId/inspections')
  @RequireOrganizationAccess('vehicles.verify')
  inspections(
    @CurrentOrganization() access: OrganizationAccess,
    @Param('vehicleId', ParseUUIDPipe) vehicleId: string,
  ): Promise<VehicleInspection[]> {
    return this.codes.inspections(access, vehicleId);
  }
}

/** Platform staff read any organization's QR codes (ADR-092). Reading grants nothing. */
@ApiTags('admin')
@ApiBearerAuth()
@RequirePlatformPermission('credentials.read')
@Controller({ path: 'admin/credentials', version: '1' })
export class AdminCredentialsController {
  constructor(
    private readonly credentials: CredentialsService,
    private readonly codes: VehicleCodesService,
  ) {}

  @Post('staff/verify')
  @HttpCode(HttpStatus.OK)
  verifyStaff(
    @CurrentAuth() auth: Authenticated,
    @Body() body: VerifyStaffCredentialDto,
    @ReqMeta() meta: RequestMeta,
  ): Promise<StaffCredentialVerification> {
    return this.credentials.verify(null, body.qr, auth.user.id, meta);
  }

  @Post('vehicles/verify')
  @HttpCode(HttpStatus.OK)
  verifyVehicle(
    @CurrentAuth() auth: Authenticated,
    @Body() body: VerifyVehicleDto,
    @ReqMeta() meta: RequestMeta,
  ): Promise<VehicleVerification> {
    return this.codes.verify(null, body.qr, auth.user.id, meta);
  }
}
