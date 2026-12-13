import { BadRequestException, Controller, Get, Param, ParseUUIDPipe, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { ChangeEntity, ChangeRecord } from '@vtp/shared-types';
import { CHANGE_ENTITIES } from '@vtp/shared-types';
import { DatabaseService } from '../../database/database.service.js';
import { RequirePlatformPermission } from '../identity/platform-role.guard.js';
import { RequireOrganizationAccess } from '../organizations/organization-access.js';
import { listChanges } from './history.js';

const parseQuery = (entity?: string, before?: string, limit?: string) => {
  if (entity && !(CHANGE_ENTITIES as readonly string[]).includes(entity)) {
    throw new BadRequestException('Unknown entity');
  }
  const at = before ? new Date(before) : undefined;
  if (at && Number.isNaN(at.getTime())) throw new BadRequestException('Invalid date');
  const size = Math.min(Math.max(Number(limit) || 100, 1), 200);
  return { entity: entity as ChangeEntity | undefined, before: at, limit: size };
};

/** Platform staff read the history of rates, receiving accounts, official fares and zones (ADR-097). */
@ApiTags('admin')
@ApiBearerAuth()
@RequirePlatformPermission('finance.manage')
@Controller({ path: 'admin/change-history', version: '1' })
export class AdminChangeHistoryController {
  constructor(private readonly database: DatabaseService) {}

  @Get()
  list(
    @Query('entity') entity?: string,
    @Query('organizationId') organizationId?: string,
    @Query('before') before?: string,
    @Query('limit') limit?: string,
  ): Promise<ChangeRecord[]> {
    const q = parseQuery(entity, before, limit);
    return listChanges(this.database.db, {
      entities: q.entity ? [q.entity] : undefined,
      organizationId,
      before: q.before,
      limit: q.limit,
    });
  }
}

/** An operator's own rate and receiving-account history. */
@ApiTags('history')
@ApiBearerAuth()
@Controller({ path: 'organizations/:organizationId/change-history', version: '1' })
export class OrganizationChangeHistoryController {
  constructor(private readonly database: DatabaseService) {}

  @Get()
  @RequireOrganizationAccess('routes.manage')
  list(
    @Param('organizationId', ParseUUIDPipe) organizationId: string,
    @Query('before') before?: string,
    @Query('limit') limit?: string,
  ): Promise<ChangeRecord[]> {
    const q = parseQuery(undefined, before, limit);
    return listChanges(this.database.db, {
      entities: ['exchange_rate', 'payment_account'],
      organizationId,
      before: q.before,
      limit: q.limit,
    });
  }
}
