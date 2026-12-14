import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { TOURISM_KINDS, type TourismItem, type TourismKind } from '@vtp/shared-types';
import { CurrentAuth, Public, ReqMeta } from '../identity/auth.decorators.js';
import { RequirePlatformPermission } from '../identity/platform-role.guard.js';
import type { Authenticated, RequestMeta } from '../identity/sessions.service.js';
import { SaveTourismItemDto } from './tourism.dto.js';
import { TourismService } from './tourism.service.js';

/** Published tourism offers, for the public website. */
@ApiTags('tourism')
@Controller({ path: 'tourism', version: '1' })
export class TourismController {
  constructor(private readonly tourism: TourismService) {}

  @Public()
  @Get()
  list(@Query('kind') kind?: string): Promise<TourismItem[]> {
    const value = (TOURISM_KINDS as readonly string[]).includes(kind ?? '')
      ? (kind as TourismKind)
      : undefined;
    return this.tourism.listPublic(value);
  }

  @Public()
  @Get(':slug')
  one(@Param('slug') slug: string): Promise<TourismItem> {
    return this.tourism.getPublic(slug);
  }
}

/** Platform admins manage the offers (same permission as the landing page). */
@ApiTags('admin')
@ApiBearerAuth()
@RequirePlatformPermission('site.manage')
@Controller({ path: 'admin/tourism', version: '1' })
export class AdminTourismController {
  constructor(private readonly tourism: TourismService) {}

  @Get()
  list(): Promise<TourismItem[]> {
    return this.tourism.listAll();
  }

  @Get(':id')
  one(@Param('id', ParseUUIDPipe) id: string): Promise<TourismItem> {
    return this.tourism.get(id);
  }

  @Post()
  create(
    @Body() body: SaveTourismItemDto,
    @CurrentAuth() auth: Authenticated,
    @ReqMeta() meta: RequestMeta,
  ): Promise<TourismItem> {
    return this.tourism.create(body, auth, meta);
  }

  @Put(':id')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: SaveTourismItemDto,
    @CurrentAuth() auth: Authenticated,
    @ReqMeta() meta: RequestMeta,
  ): Promise<TourismItem> {
    return this.tourism.update(id, body, auth, meta);
  }

  @Delete(':id')
  @HttpCode(204)
  async remove(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentAuth() auth: Authenticated,
    @ReqMeta() meta: RequestMeta,
  ): Promise<void> {
    await this.tourism.remove(id, auth, meta);
  }
}
