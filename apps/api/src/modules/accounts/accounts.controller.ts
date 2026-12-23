import {
  Body,
  Controller,
  Delete,
  Get,
  Patch,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import {
  ORGANIZATION_ROLES,
  type AccountOrganizationOption,
  type AdminAccount,
  type AdminAccountDetail,
  type AdminAccountPage,
  type AccountAbuseSignal,
  type GuestBurst,
  type OrganizationRole,
  type PlatformRole,
} from '@vtp/shared-types';
import { CurrentAuth, ReqMeta } from '../identity/auth.decorators.js';
import { RequirePlatformPermission } from '../identity/platform-role.guard.js';
import type { Authenticated, RequestMeta } from '../identity/sessions.service.js';
import {
  BlockAccountDto,
  CreateAccountDto,
  SetPlatformRoleDto,
  UpdateAccountDto,
} from './accounts.dto.js';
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

  /** Accounts holding seats without paying, skipping cash reservations or with payments rejected (ADR-228). */
  @Get('abuse')
  abuse(): Promise<AccountAbuseSignal[]> {
    return this.accounts.abuse();
  }

  @Get('blocked')
  blocked(): Promise<AdminAccount[]> {
    return this.accounts.blocked();
  }

  /** The newest real accounts, to browse without searching (ADR-147). */
  @Get('recent')
  recent(): Promise<AdminAccount[]> {
    return this.accounts.recent();
  }

  /** Everyone with a platform role (ADR-147). */
  @Get('staff')
  @RequirePlatformPermission('staff.manage')
  staff(): Promise<AdminAccount[]> {
    return this.accounts.staff();
  }

  /** Organizations to pick in the account list filter. */
  @Get('organizations')
  organizationOptions(): Promise<AccountOrganizationOption[]> {
    return this.accounts.organizationOptions();
  }

  /** Real accounts, filtered and paged: `?q=&role=any|none|<role>&status=&page=` (ADR-152). */
  @Get('list')
  list(
    @Query('q') q = '',
    @Query('role') role = '',
    @Query('status') status = '',
    @Query('page') page = '1',
    @Query('orgRole') orgRole = '',
    @Query('organizationId') organizationId = '',
  ): Promise<AdminAccountPage> {
    return this.accounts.list({
      orgRole: (ORGANIZATION_ROLES as readonly string[]).includes(String(orgRole))
        ? (orgRole as OrganizationRole)
        : String(orgRole) === 'any'
          ? 'any'
          : '',
      organizationId: /^[0-9a-f-]{36}$/i.test(String(organizationId)) ? String(organizationId) : '',
      q: String(q).slice(0, 100),
      role: (['any', 'none', 'admin', 'reviewer', 'finance', 'support'].includes(String(role))
        ? role
        : '') as PlatformRole | 'any' | 'none' | '',
      status: (['active', 'suspended', 'deleted'].includes(String(status)) ? status : '') as
        'active' | 'suspended' | 'deleted' | '',
      page: Number(page),
    });
  }

  @Post()
  @RequirePlatformPermission('staff.manage')
  create(
    @CurrentAuth() auth: Authenticated,
    @Body() body: CreateAccountDto,
    @ReqMeta() meta: RequestMeta,
  ): Promise<AdminAccountDetail> {
    return this.accounts.create(auth, body, meta);
  }

  @Get(':userId')
  detail(@Param('userId', ParseUUIDPipe) userId: string): Promise<AdminAccountDetail> {
    return this.accounts.detail(userId);
  }

  /** Gives or takes away a platform role; admins only, never on yourself (ADR-147). */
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

  @Patch(':userId')
  @RequirePlatformPermission('staff.manage')
  update(
    @CurrentAuth() auth: Authenticated,
    @Param('userId', ParseUUIDPipe) userId: string,
    @Body() body: UpdateAccountDto,
    @ReqMeta() meta: RequestMeta,
  ): Promise<AdminAccountDetail> {
    return this.accounts.update(auth, userId, body, meta);
  }

  @Post(':userId/close-sessions')
  @RequirePlatformPermission('staff.manage')
  @HttpCode(HttpStatus.NO_CONTENT)
  closeSessions(
    @CurrentAuth() auth: Authenticated,
    @Param('userId', ParseUUIDPipe) userId: string,
    @ReqMeta() meta: RequestMeta,
  ): Promise<void> {
    return this.accounts.closeSessions(auth, userId, meta);
  }

  @Delete(':userId')
  @RequirePlatformPermission('staff.manage')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(
    @CurrentAuth() auth: Authenticated,
    @Param('userId', ParseUUIDPipe) userId: string,
    @ReqMeta() meta: RequestMeta,
  ): Promise<void> {
    return this.accounts.remove(auth, userId, meta);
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
