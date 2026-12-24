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
  HELP_AUDIENCES,
  isLocale,
  type AdminHelpEntry,
  type HelpAudience,
  type HelpEntry,
  type HelpPreviewEntry,
} from '@vtp/shared-types';
import { ApiException } from '../../common/errors/api.exception.js';
import { CurrentAuth, Public, ReqMeta } from '../identity/auth.decorators.js';
import { RequirePlatformPermission } from '../identity/platform-role.guard.js';
import type { Authenticated, RequestMeta } from '../identity/sessions.service.js';
import { HelpEntryDto } from './help.dto.js';
import { HelpService } from './help.service.js';

/** What the apps and the operator portal show in their help center. */
@ApiTags('help')
@Controller({ path: 'help', version: '1' })
export class HelpController {
  constructor(private readonly help: HelpService) {}

  @Public()
  @Get()
  list(
    @Query('audience') audience?: string,
    @Query('locale') locale?: string,
  ): Promise<HelpEntry[]> {
    if (!HELP_AUDIENCES.includes(audience as HelpAudience)) {
      throw new ApiException('VALIDATION_FAILED', 'Unknown audience', 400);
    }
    return this.help.list(audience as HelpAudience, isLocale(locale) ? locale : 'es');
  }
}

/** The platform's editor of the help center. */
@ApiTags('admin')
@ApiBearerAuth()
@RequirePlatformPermission('site.manage')
@Controller({ path: 'admin/help', version: '1' })
export class AdminHelpController {
  constructor(private readonly help: HelpService) {}

  /** Each audience's help as it will look, with drafts and scheduled entries marked. */
  @Get('preview')
  preview(
    @Query('audience') audience?: string,
    @Query('locale') locale?: string,
  ): Promise<HelpPreviewEntry[]> {
    if (!HELP_AUDIENCES.includes(audience as HelpAudience)) {
      throw new ApiException('VALIDATION_FAILED', 'Unknown audience', 400);
    }
    return this.help.preview(audience as HelpAudience, isLocale(locale) ? locale : 'es');
  }

  @Get()
  list(): Promise<AdminHelpEntry[]> {
    return this.help.adminList();
  }

  @Post()
  create(
    @Body() body: HelpEntryDto,
    @CurrentAuth() auth: Authenticated,
    @ReqMeta() meta: RequestMeta,
  ): Promise<AdminHelpEntry> {
    return this.help.create(body, auth, meta);
  }

  @Post('defaults')
  seed(
    @CurrentAuth() auth: Authenticated,
    @ReqMeta() meta: RequestMeta,
  ): Promise<AdminHelpEntry[]> {
    return this.help.seedDefaults(auth, meta);
  }

  @Put(':id')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: HelpEntryDto,
    @CurrentAuth() auth: Authenticated,
    @ReqMeta() meta: RequestMeta,
  ): Promise<AdminHelpEntry> {
    return this.help.update(id, body, auth, meta);
  }

  @Delete(':id')
  @HttpCode(204)
  async remove(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentAuth() auth: Authenticated,
    @ReqMeta() meta: RequestMeta,
  ): Promise<void> {
    await this.help.remove(id, auth, meta);
  }
}
