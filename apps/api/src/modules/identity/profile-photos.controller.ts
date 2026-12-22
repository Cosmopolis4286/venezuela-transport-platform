import {
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Put,
  Res,
  StreamableFile,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiBody, ApiConsumes, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { CurrentAuth, ReqMeta } from './auth.decorators.js';
import type { Authenticated, RequestMeta } from './sessions.service.js';
import { ProfilePhotosService, type ProfilePhotoFile } from './profile-photos.service.js';

function sendPhoto(res: Response, file: ProfilePhotoFile): StreamableFile {
  res.set({
    'Content-Type': file.contentType,
    'Cache-Control': 'private, no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  return new StreamableFile(file.stream);
}

@ApiTags('me')
@ApiBearerAuth()
@Controller({ path: 'me/profile-photo', version: '1' })
export class ProfilePhotosController {
  constructor(private readonly photos: ProfilePhotosService) {}

  @Put()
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
    @UploadedFile() file: { buffer: Buffer; size: number } | undefined,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.photos.upload(auth.user.id, file, meta.ip);
  }

  @Get('file')
  async file(
    @CurrentAuth() auth: Authenticated,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    return sendPhoto(res, await this.photos.file(auth.user.id));
  }

  @Delete()
  @HttpCode(HttpStatus.OK)
  remove(@CurrentAuth() auth: Authenticated, @ReqMeta() meta: RequestMeta) {
    return this.photos.remove(auth.user.id, meta.ip);
  }
}
