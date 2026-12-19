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
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { AdminAccount, AdminAccountDetail, GuestBurst } from '@vtp/shared-types';
import { CurrentAuth, ReqMeta } from '../identity/auth.decorators.js';
import { RequirePlatformPermission } from '../identity/platform-role.guard.js';
import type { Authenticated, RequestMeta } from '../identity/sessions.service.js';
import { BlockAccountDto, SetPlatformRoleDto } from './accounts.dto.js';
import { AccountsService } from './accounts.service.js';

/** Staff find an account and block it, with a reason (ADR-078). */
@ApiTags('admin')
@ApiBearerAuth()
@RequirePlatformPermission('accounts.block')
@Controller({ path: 'admin/accounts', version: '1' })
export class AccountsController {
  constructor(private readonly accounts: AccountsService) {}

  /** `?q=` an e-mail, phone, name or id (3 characters or more). */
  @Get()
  search(@Query('q') q = ''): Promise<AdminAccount[]> {
    return this.accounts.search(String(q).slice(0, 100));
  }

  /** Addresses that created many guests in a day: a warning, not a block (ADR-082). */
  @Get('bursts')
  bursts(): Promise<GuestBurst[]> {
    return this.accounts.guestBursts();
  }

  @Get('blocked')
  blocked(): Promise<AdminAccount[]> {
    return this.accounts.blocked();
  }

  /** The newest real accounts, to browse without searching (ADR-144). */
  @Get('recent')
  recent(): Promise<AdminAccount[]> {
    return this.accounts.recent();
  }

  /** Everyone with a platform role (ADR-144). */
  @Get('staff')
  @RequirePlatformPermission('staff.manage')
  staff(): Promise<AdminAccount[]> {
    return this.accounts.staff();
  }

  @Get(':userId')
  detail(@Param('userId', ParseUUIDPipe) userId: string): Promise<AdminAccountDetail> {
    return this.accounts.detail(userId);
  }

  /** Gives or takes away a platform role; admins only, never on yourself (ADR-144). */
  @Put(':userId/platform-role')
  @RequirePlatformPermission('staff.manage')
  setPlatformRole(
    @CurrentAuth() auth: Authenticated,
    @Param('userId', ParseUUIDPipe) userId: string,
    @Body() body: SetPlatformRoleDto,
    @ReqMeta() meta: RequestMeta,
  ): Promise<AdminAccountDetail> {
    return this.accounts.setPlatformRole(auth, userId, body.role, meta);
  }

  @Post(':userId/block')
  @HttpCode(HttpStatus.OK)
  block(
    @CurrentAuth() auth: Authenticated,
    @Param('userId', ParseUUIDPipe) userId: string,
    @Body() body: BlockAccountDto,
    @ReqMeta() meta: RequestMeta,
  ): Promise<AdminAccount> {
    return this.accounts.block(auth, userId, body.reason, meta);
  }

  @Post(':userId/unblock')
  @HttpCode(HttpStatus.OK)
  unblock(
    @CurrentAuth() auth: Authenticated,
    @Param('userId', ParseUUIDPipe) userId: string,
    @ReqMeta() meta: RequestMeta,
  ): Promise<AdminAccount> {
    return this.accounts.unblock(auth, userId, meta);
  }
}
