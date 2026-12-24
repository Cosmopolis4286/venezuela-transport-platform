import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiProperty, ApiTags } from '@nestjs/swagger';
import type {
  JoinWaitlistRequest,
  WaitlistEntry,
  WaitlistResumedEntry,
  WaitlistSuggestion,
} from '@vtp/shared-types';
import { IsUUID } from 'class-validator';
import { CurrentAuth } from '../identity/auth.decorators.js';
import type { Authenticated } from '../identity/sessions.service.js';
import { WaitlistService } from './waitlist.service.js';

class JoinWaitlistDto implements JoinWaitlistRequest {
  @ApiProperty()
  @IsUUID()
  routeId!: string;
}

/** The passenger's own waitlist (ADR-131). */
@ApiTags('waitlist')
@ApiBearerAuth()
@Controller({ path: 'me/waitlist', version: '1' })
export class WaitlistController {
  constructor(private readonly waitlist: WaitlistService) {}

  @Get()
  list(@CurrentAuth() auth: Authenticated): Promise<WaitlistEntry[]> {
    return this.waitlist.list(auth.user.id);
  }

  /** Routes that ran again and the passenger was told about, for the last two weeks. */
  @Get('resumed')
  resumed(@CurrentAuth() auth: Authenticated): Promise<WaitlistResumedEntry[]> {
    return this.waitlist.resumed(auth.user.id);
  }

  /** Routes not running now that the passenger can ask to be told about. */
  @Get('suggestions')
  suggestions(@CurrentAuth() auth: Authenticated): Promise<WaitlistSuggestion[]> {
    return this.waitlist.suggestions(auth.user.id);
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
