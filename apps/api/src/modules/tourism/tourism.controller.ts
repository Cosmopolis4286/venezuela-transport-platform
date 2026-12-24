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
import {
  TOURISM_KINDS,
  type TourismDeparture,
  type TourismItem,
  type TourismKind,
} from '@vtp/shared-types';
import { CurrentAuth, Public, ReqMeta } from '../identity/auth.decorators.js';
import { RequirePlatformPermission } from '../identity/platform-role.guard.js';
import type { Authenticated, RequestMeta } from '../identity/sessions.service.js';
import { TourismDeparturesService } from './tourism-departures.service.js';
import { SaveTourismDepartureDto, SaveTourismItemDto } from './tourism.dto.js';
import { TourismService } from './tourism.service.js';

/** Published tourism offers, for the public website. */
@ApiTags('tourism')
@Controller({ path: 'tourism', version: '1' })
export class TourismController {
  constructor(
    private readonly tourism: TourismService,
    private readonly departures: TourismDeparturesService,
  ) {}

  @Public()
  @Get()
  list(@Query('kind') kind?: string): Promise<TourismItem[]> {
    const value = (TOURISM_KINDS as readonly string[]).includes(kind ?? '')
      ? (kind as TourismKind)
      : undefined;
    return this.tourism.listPublic(value);
  }

  /** Upcoming open departures, with the seats left. */
  @Public()
  @Get(':slug/departures')
  upcoming(@Param('slug') slug: string): Promise<TourismDeparture[]> {
    return this.departures.listPublic(slug);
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
  constructor(
    private readonly tourism: TourismService,
    private readonly departures: TourismDeparturesService,
  ) {}

  @Get(':id/departures')
  departuresOf(@Param('id', ParseUUIDPipe) id: string): Promise<TourismDeparture[]> {
    return this.departures.listAll(id);
  }

  @Post(':id/departures')
  addDeparture(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: SaveTourismDepartureDto,
    @CurrentAuth() auth: Authenticated,
    @ReqMeta() meta: RequestMeta,
  ): Promise<TourismDeparture> {
    return this.departures.create(id, body, auth, meta);
  }

  @Put('departures/:departureId')
  updateDeparture(
    @Param('departureId', ParseUUIDPipe) departureId: string,
    @Body() body: SaveTourismDepartureDto,
    @CurrentAuth() auth: Authenticated,
    @ReqMeta() meta: RequestMeta,
  ): Promise<TourismDeparture> {
    return this.departures.update(departureId, body, auth, meta);
  }

  @Delete('departures/:departureId')
  @HttpCode(204)
  async removeDeparture(
    @Param('departureId', ParseUUIDPipe) departureId: string,
    @CurrentAuth() auth: Authenticated,
    @ReqMeta() meta: RequestMeta,
  ): Promise<void> {
    await this.departures.remove(departureId, auth, meta);
  }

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
