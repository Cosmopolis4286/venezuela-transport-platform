import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiProperty, ApiTags } from '@nestjs/swagger';
import type { JoinWaitlistRequest, WaitlistEntry } from '@vtp/shared-types';
import { IsUUID } from 'class-validator';
import { CurrentAuth } from '../identity/auth.decorators.js';
import type { Authenticated } from '../identity/sessions.service.js';
import { WaitlistService } from './waitlist.service.js';

class JoinWaitlistDto implements JoinWaitlistRequest {
  @ApiProperty()
  @IsUUID()
  routeId!: string;
}

/** The passenger's own waitlist (ADR-130). */
@ApiTags('waitlist')
@ApiBearerAuth()
@Controller({ path: 'me/waitlist', version: '1' })
export class WaitlistController {
  constructor(private readonly waitlist: WaitlistService) {}

  @Get()
  list(@CurrentAuth() auth: Authenticated): Promise<WaitlistEntry[]> {
    return this.waitlist.list(auth.user.id);
  }

  @Post()
  join(
    @Body() body: JoinWaitlistDto,
    @CurrentAuth() auth: Authenticated,
  ): Promise<WaitlistEntry[]> {
    return this.waitlist.join(auth.user.id, body.routeId);
  }

  @Delete(':routeId')
  leave(
    @Param('routeId', ParseUUIDPipe) routeId: string,
    @CurrentAuth() auth: Authenticated,
  ): Promise<WaitlistEntry[]> {
    return this.waitlist.leave(auth.user.id, routeId);
  }
}
