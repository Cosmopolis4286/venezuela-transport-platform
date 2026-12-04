import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Res,
  StreamableFile,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiBody, ApiConsumes, ApiTags } from '@nestjs/swagger';
import type { DriverPhoto, DriverPhotoForReview, MyDriverPhoto } from '@vtp/shared-types';
import type { Response } from 'express';
import { CurrentAuth, ReqMeta } from '../identity/auth.decorators.js';
import { RequirePlatformPermission } from '../identity/platform-role.guard.js';
import type { Authenticated, RequestMeta } from '../identity/sessions.service.js';
import {
  CurrentOrganization,
  RequireOrganizationAccess,
  type OrganizationAccess,
} from '../organizations/organization-access.js';
import { DriverPhotosService, type PhotoFile } from './driver-photos.service.js';
import { ReviewDriverPhotoDto } from './onboarding.dto.js';
import type { UploadedFile as Upload } from './onboarding.service.js';

/** Sent to be shown, never cached by the phone or a proxy. */
function sendPhoto(res: Response, file: PhotoFile): StreamableFile {
  res.set({ 'Content-Type': file.contentType, 'Cache-Control': 'private, no-store' });
  return new StreamableFile(file.stream);
}

/** The driver's own photo, and the photo of the driver of a passenger's trip (ADR-053). */
@ApiTags('driver-photos')
@ApiBearerAuth()
@Controller({ path: 'me', version: '1' })
export class MyDriverPhotoController {
  constructor(private readonly photos: DriverPhotosService) {}

  @Get('driver-photo')
  mine(@CurrentAuth() auth: Authenticated): Promise<MyDriverPhoto> {
    return this.photos.mine(auth.user.id);
  }

  /** A selfie (multipart field `file`, JPG or PNG); reviewed before passengers see it. */
  @Put('driver-photo')
  @UseInterceptors(FileInterceptor('file'))
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['file'],
      properties: { file: { type: 'string', format: 'binary' } },
    },
  })
  upload(
    @CurrentAuth() auth: Authenticated,
    @UploadedFile() file: Upload | undefined,
    @ReqMeta() meta: RequestMeta,
  ): Promise<MyDriverPhoto> {
    return this.photos.upload(auth, file, meta);
  }

  @Get('driver-photo/file')
  async file(
    @CurrentAuth() auth: Authenticated,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    return sendPhoto(res, await this.photos.ownFile(auth.user.id));
  }

  /** The approved photo of the driver of a paid booking ("Vecino verificado"). */
  @Get('bookings/:bookingId/driver-photo')
  async forBooking(
    @CurrentAuth() auth: Authenticated,
    @Param('bookingId', ParseUUIDPipe) bookingId: string,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    return sendPhoto(res, await this.photos.forBooking(auth.user.id, bookingId));
  }
}

/** Platform staff review every driver's photo. */
@ApiTags('driver-photos')
@ApiBearerAuth()
@RequirePlatformPermission('applications.review')
@Controller({ path: 'admin/driver-photos', version: '1' })
export class AdminDriverPhotosController {
  constructor(private readonly photos: DriverPhotosService) {}

  @Get()
  pending(): Promise<DriverPhotoForReview[]> {
    return this.photos.pending();
  }

  @Get(':photoId/file')
  async file(
    @Param('photoId', ParseUUIDPipe) photoId: string,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    return sendPhoto(res, await this.photos.reviewFile(photoId));
  }

  @Post(':photoId/review')
  @HttpCode(HttpStatus.OK)
  review(
    @CurrentAuth() auth: Authenticated,
    @Param('photoId', ParseUUIDPipe) photoId: string,
    @Body() body: ReviewDriverPhotoDto,
    @ReqMeta() meta: RequestMeta,
  ): Promise<DriverPhoto> {
    return this.photos.review(auth, photoId, body, meta);
  }
}

/** A company reviews the photos of its own drivers. */
@ApiTags('driver-photos')
@ApiBearerAuth()
@RequireOrganizationAccess('members.manage')
@Controller({ path: 'organizations/:organizationId/driver-photos', version: '1' })
export class OrganizationDriverPhotosController {
  constructor(private readonly photos: DriverPhotosService) {}

  @Get()
  pending(@CurrentOrganization() access: OrganizationAccess): Promise<DriverPhotoForReview[]> {
    return this.photos.pending(access.organization.id);
  }

  @Get(':photoId/file')
  async file(
    @CurrentOrganization() access: OrganizationAccess,
    @Param('photoId', ParseUUIDPipe) photoId: string,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    return sendPhoto(res, await this.photos.reviewFile(photoId, access.organization.id));
  }

  @Post(':photoId/review')
  @HttpCode(HttpStatus.OK)
  review(
    @CurrentOrganization() access: OrganizationAccess,
    @CurrentAuth() auth: Authenticated,
    @Param('photoId', ParseUUIDPipe) photoId: string,
    @Body() body: ReviewDriverPhotoDto,
    @ReqMeta() meta: RequestMeta,
  ): Promise<DriverPhoto> {
    return this.photos.review(auth, photoId, body, meta, access);
  }
}
