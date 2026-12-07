import { Type } from 'class-transformer';
import { IsDateString, IsInt, IsOptional, Max, Min } from 'class-validator';

/**
 * History lists page backwards in time: `before` is the `createdAt` of the last item already shown
 * and `limit` the page size. Without them the first (newest) page comes back, as before.
 */
export class HistoryPageQuery {
  @IsOptional()
  @IsDateString()
  before?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;
}

export const DEFAULT_HISTORY_PAGE = 20;
