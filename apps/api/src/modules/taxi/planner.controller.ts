import { Controller, Get, Query } from '@nestjs/common';
import { ApiPropertyOptional, ApiTags } from '@nestjs/swagger';
import { PLAN_RIDE_FILTERS, type PlanRideFilter, type TripPlan } from '@vtp/shared-types';
import { IsIn, IsOptional } from 'class-validator';
import { TtlCache } from '../../common/ttl-cache.js';
import { Public } from '../identity/auth.decorators.js';
import { DepartureSearchQueryDto } from '../network/network.dto.js';
import { PlannerService } from './planner.service.js';

export class PlanQueryDto extends DepartureSearchQueryDto {
  @ApiPropertyOptional({
    enum: PLAN_RIDE_FILTERS,
    description: 'Rides to a terminal the passenger accepts; `none`: buses only (default `all`)',
  })
  @IsOptional()
  @IsIn(PLAN_RIDE_FILTERS)
  rides?: PlanRideFilter;
}

/** How long an identical plan search is answered from memory (seats are checked when booking). */
const PLAN_CACHE_MS = 8_000;

@ApiTags('network')
@Controller({ path: 'search', version: '1' })
export class PlannerController {
  private readonly cache = new TtlCache<TripPlan[]>(PLAN_CACHE_MS);

  constructor(private readonly planner: PlannerService) {}

  /**
   * Public: ways to make a trip, ordered by arrival with the fastest, cheapest and simplest
   * marked (ADR-324): buses alone, with changes, or a taxi or motorcycle taxi to a terminal and a
   * bus from it. A plan is only a suggestion: each leg is booked on its own.
   */
  @Public()
  @Get('plans')
  plans(@Query() query: PlanQueryDto): Promise<TripPlan[]> {
    const rides = query.rides ?? 'all';
    return this.cache.get(
      `${query.from}|${query.to}|${query.date}|${query.mode ?? ''}|${rides}`,
      () => this.planner.plans(query.from, query.to, query.date, query.mode, rides),
    );
  }
}
