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
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { Goal } from '@vtp/shared-types';
import { CurrentAuth, ReqMeta } from '../identity/auth.decorators.js';
import { RequirePlatformPermission } from '../identity/platform-role.guard.js';
import type { Authenticated, RequestMeta } from '../identity/sessions.service.js';
import { CreateGoalDto, UpdateGoalDto } from './goals.dto.js';
import { GoalsService } from './goals.service.js';

/** The platform's goals (ADR-303): staff with `goals.view` read, `goals.manage` writes. */
@ApiTags('admin')
@ApiBearerAuth()
@Controller({ path: 'admin/goals', version: '1' })
export class GoalsController {
  constructor(private readonly goals: GoalsService) {}

  @Get()
  @RequirePlatformPermission('goals.view')
  list(): Promise<Goal[]> {
    return this.goals.list();
  }

  @Post()
  @RequirePlatformPermission('goals.manage')
  create(
    @Body() body: CreateGoalDto,
    @CurrentAuth() auth: Authenticated,
    @ReqMeta() meta: RequestMeta,
  ): Promise<Goal> {
    return this.goals.create(body, auth, meta);
  }

  @Patch(':id')
  @RequirePlatformPermission('goals.manage')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: UpdateGoalDto,
    @CurrentAuth() auth: Authenticated,
    @ReqMeta() meta: RequestMeta,
  ): Promise<Goal> {
    return this.goals.update(id, body, auth, meta);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePlatformPermission('goals.manage')
  async remove(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentAuth() auth: Authenticated,
    @ReqMeta() meta: RequestMeta,
  ): Promise<void> {
    await this.goals.remove(id, auth, meta);
  }
}
