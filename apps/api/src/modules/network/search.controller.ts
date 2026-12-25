import { Controller, Get, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { Departure, Journey, NextDeparture } from '@vtp/shared-types';
import { TtlCache } from '../../common/ttl-cache.js';
import { Public } from '../identity/auth.decorators.js';
import { DepartureSearchQueryDto } from './network.dto.js';
import { SearchService } from './search.service.js';

/** How long an identical public search is answered from memory. */
const SEARCH_CACHE_MS = 8_000;
const keyOf = (q: DepartureSearchQueryDto) => `${q.from}|${q.to}|${q.date}|${q.mode ?? ''}`;

@ApiTags('network')
@Controller({ path: 'search', version: '1' })
export class SearchController {
  /**
   * Many people search the same popular stretch: identical searches within a few seconds share
   * one answer. Seats are verified again when booking, so a count that is a few seconds old
   * cannot oversell.
   */
  private readonly departuresCache = new TtlCache<Departure[]>(SEARCH_CACHE_MS);
  private readonly nextCache = new TtlCache<NextDeparture>(SEARCH_CACHE_MS);
  private readonly journeysCache = new TtlCache<Journey[]>(SEARCH_CACHE_MS);

  constructor(private readonly search: SearchService) {}

  /** Public: departures between two stops on a local date, sorted by departure time. */
  @Public()
  @Get('departures')
  departures(@Query() query: DepartureSearchQueryDto): Promise<Departure[]> {
    return this.departuresCache.get(keyOf(query), () =>
      this.search.departures(query.from, query.to, query.date, query.mode),
    );
  }

  /** Public: the next day with departures after `date`, for an empty search to suggest (ADR-156). */
  @Public()
  @Get('next-departure')
  nextDeparture(@Query() query: DepartureSearchQueryDto): Promise<NextDeparture> {
    return this.nextCache.get(keyOf(query), () =>
      this.search.nextDepartureDate(query.from, query.to, query.date, query.mode),
    );
  }

  /**
   * Public: trips with one change between two stops (ADR-141), best first. Each leg is booked on
   * its own with the usual booking flow; a journey is only a suggestion.
   */
  @Public()
  @Get('journeys')
  journeys(@Query() query: DepartureSearchQueryDto): Promise<Journey[]> {
    return this.journeysCache.get(keyOf(query), () =>
      this.search.journeys(query.from, query.to, query.date, query.mode),
    );
  }
}
