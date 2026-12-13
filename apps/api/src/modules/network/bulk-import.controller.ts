import { Body, Controller, HttpCode, HttpStatus, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { NetworkImportResult } from '@vtp/shared-types';
import { CurrentAuth, ReqMeta } from '../identity/auth.decorators.js';
import { RequirePlatformPermission } from '../identity/platform-role.guard.js';
import type { Authenticated, RequestMeta } from '../identity/sessions.service.js';
import { NetworkImportService } from './bulk-import.service.js';
import { NetworkImportDto } from './network.dto.js';

/** Platform staff load stops, routes, fares and schedules from one CSV (ADR-093). */
@ApiTags('admin')
@ApiBearerAuth()
@RequirePlatformPermission('network.manage')
@Controller({ path: 'admin/network/import', version: '1' })
export class NetworkImportController {
  constructor(private readonly imports: NetworkImportService) {}

  @Post()
  @HttpCode(HttpStatus.OK)
  run(
    @Body() body: NetworkImportDto,
    @CurrentAuth() auth: Authenticated,
    @ReqMeta() meta: RequestMeta,
  ): Promise<NetworkImportResult> {
    return this.imports.run(body.csv, body.apply, auth, meta);
  }
}
