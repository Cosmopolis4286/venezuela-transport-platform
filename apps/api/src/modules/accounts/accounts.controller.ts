import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { AdminAccount, GuestBurst } from '@vtp/shared-types';
import { CurrentAuth, ReqMeta } from '../identity/auth.decorators.js';
import { RequirePlatformPermission } from '../identity/platform-role.guard.js';
import type { Authenticated, RequestMeta } from '../identity/sessions.service.js';
import { BlockAccountDto } from './accounts.dto.js';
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
