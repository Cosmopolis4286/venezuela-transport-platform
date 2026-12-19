import { Controller, Get, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { Departure, Journey, NextDeparture } from '@vtp/shared-types';
import { Public } from '../identity/auth.decorators.js';
import { DepartureSearchQueryDto } from './network.dto.js';
import { SearchService } from './search.service.js';

@ApiTags('network')
@Controller({ path: 'search', version: '1' })
export class SearchController {
  constructor(private readonly search: SearchService) {}

  /** Public: departures between two stops on a local date, sorted by departure time. */
  @Public()
  @Get('departures')
  departures(@Query() query: DepartureSearchQueryDto): Promise<Departure[]> {
    return this.search.departures(query.from, query.to, query.date, query.mode);
  }

  /** Public: the next day with departures after `date`, for an empty search to suggest (ADR-155). */
  @Public()
  @Get('next-departure')
  nextDeparture(@Query() query: DepartureSearchQueryDto): Promise<NextDeparture> {
    return this.search.nextDepartureDate(query.from, query.to, query.date, query.mode);
  }

  /**
   * Public: trips with one change between two stops (ADR-141), best first. Each leg is booked on
   * its own with the usual booking flow; a journey is only a suggestion.
   */
  @Public()
  @Get('journeys')
  journeys(@Query() query: DepartureSearchQueryDto): Promise<Journey[]> {
    return this.search.journeys(query.from, query.to, query.date, query.mode);
  }
}
