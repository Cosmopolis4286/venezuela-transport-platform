import { ApiPropertyOptional } from '@nestjs/swagger';
import type { ReportRangeQuery } from '@vtp/shared-types';
import { IsOptional } from 'class-validator';
import { IsCalendarDate } from '../../common/validators/is-calendar-date.js';

export class ReportRangeQueryDto implements ReportRangeQuery {
  @ApiPropertyOptional({ example: '2026-10-01', description: 'First Venezuelan day (included)' })
  @IsOptional()
  @IsCalendarDate({ message: 'from must look like 2026-10-01' })
  from?: string;

  @ApiPropertyOptional({ example: '2026-10-31', description: 'Last Venezuelan day (included)' })
  @IsOptional()
  @IsCalendarDate({ message: 'to must look like 2026-10-31' })
  to?: string;
}

export class DayCloseQueryDto {
  @ApiPropertyOptional({ example: '2026-10-01', description: 'Venezuelan day; today by default' })
  @IsOptional()
  @IsCalendarDate({ message: 'date must look like 2026-10-01' })
  date?: string;
}
