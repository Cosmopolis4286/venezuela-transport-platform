import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiProperty, ApiTags } from '@nestjs/swagger';
import type { CreateSearchAlertRequest, SearchAlert } from '@vtp/shared-types';
import { IsUUID } from 'class-validator';
import { IsCalendarDate } from '../../common/validators/is-calendar-date.js';
import { DiffersFrom } from '../../common/validators/differs-from.js';
import { CurrentAuth } from '../identity/auth.decorators.js';
import type { Authenticated } from '../identity/sessions.service.js';
import { SearchAlertsService } from './search-alerts.service.js';

class CreateSearchAlertDto implements CreateSearchAlertRequest {
  @ApiProperty()
  @IsUUID()
  fromStopId!: string;

  @ApiProperty()
  @IsUUID()
  @DiffersFrom('fromStopId')
  toStopId!: string;

  @ApiProperty({ example: '2026-11-20' })
  @IsCalendarDate({ message: 'date must be YYYY-MM-DD' })
  date!: string;
}

/** The passenger's own alerts on empty searches (ADR-177). */
@ApiTags('search-alerts')
@ApiBearerAuth()
@Controller({ path: 'me/search-alerts', version: '1' })
export class SearchAlertsController {
  constructor(private readonly alerts: SearchAlertsService) {}

  @Get()
  list(@CurrentAuth() auth: Authenticated): Promise<SearchAlert[]> {
    return this.alerts.list(auth.user.id);
  }

  @Post()
  create(
    @Body() body: CreateSearchAlertDto,
    @CurrentAuth() auth: Authenticated,
  ): Promise<SearchAlert[]> {
    return this.alerts.create(auth.user.id, body);
  }

  @Delete(':id')
  remove(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentAuth() auth: Authenticated,
  ): Promise<SearchAlert[]> {
    return this.alerts.remove(auth.user.id, id);
  }
}
