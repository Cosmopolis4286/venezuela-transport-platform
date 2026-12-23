import { Body, Controller, Get, Post, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { AdminReferralSettings, ReferralSummary } from '@vtp/shared-types';
import { CurrentAuth, ReqMeta } from '../identity/auth.decorators.js';
import { assertNotGuest } from '../identity/guest.service.js';
import { RequirePlatformPermission } from '../identity/platform-role.guard.js';
import type { Authenticated, RequestMeta } from '../identity/sessions.service.js';
import { ApplyReferralCodeDto, UpdateReferralSettingsDto } from './referrals.dto.js';
import { ReferralsService } from './referrals.service.js';

/** The passenger's invitation code and the waivers it earns (ADR-113). */
@ApiTags('referrals')
@ApiBearerAuth()
@Controller({ path: 'me/referrals', version: '1' })
export class ReferralsController {
  constructor(private readonly referrals: ReferralsService) {}

  @Get()
  mine(@CurrentAuth() auth: Authenticated): Promise<ReferralSummary> {
    assertNotGuest(auth);
    return this.referrals.summary(auth.user.id);
  }

  @Post('apply')
  apply(
    @Body() body: ApplyReferralCodeDto,
    @CurrentAuth() auth: Authenticated,
  ): Promise<ReferralSummary> {
    // Guests cost nothing to make: letting them earn waivers would invite farming (ADR-227).
    assertNotGuest(auth);
    return this.referrals.apply(auth.user.id, body.code);
  }
}

/** Turning the program on or off: platform administrators with the finance permission. */
@ApiTags('admin')
@ApiBearerAuth()
@RequirePlatformPermission('finance.manage')
@Controller({ path: 'admin/referrals', version: '1' })
export class AdminReferralsController {
  constructor(private readonly referrals: ReferralsService) {}

  @Get()
  settings(): Promise<AdminReferralSettings> {
    return this.referrals.adminSettings();
  }

  @Put()
  update(
    @Body() body: UpdateReferralSettingsDto,
    @CurrentAuth() auth: Authenticated,
    @ReqMeta() meta: RequestMeta,
  ): Promise<AdminReferralSettings> {
    return this.referrals.setEnabled(auth, body.enabled, meta);
  }
}
