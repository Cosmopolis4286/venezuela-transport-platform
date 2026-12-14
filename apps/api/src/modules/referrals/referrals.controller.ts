import { Body, Controller, Get, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { ReferralSummary } from '@vtp/shared-types';
import { CurrentAuth } from '../identity/auth.decorators.js';
import type { Authenticated } from '../identity/sessions.service.js';
import { ApplyReferralCodeDto } from './referrals.dto.js';
import { ReferralsService } from './referrals.service.js';

/** The passenger's invitation code and the waivers it earns (ADR-112). */
@ApiTags('referrals')
@ApiBearerAuth()
@Controller({ path: 'me/referrals', version: '1' })
export class ReferralsController {
  constructor(private readonly referrals: ReferralsService) {}

  @Get()
  mine(@CurrentAuth() auth: Authenticated): Promise<ReferralSummary> {
    return this.referrals.summary(auth.user.id);
  }

  @Post('apply')
  apply(
    @Body() body: ApplyReferralCodeDto,
    @CurrentAuth() auth: Authenticated,
  ): Promise<ReferralSummary> {
    return this.referrals.apply(auth.user.id, body.code);
  }
}
