import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  CURRENCIES,
  GOAL_KINDS,
  GOAL_METRICS,
  GOAL_PERIODS,
  MAX_GOAL_NOTE_LENGTH,
  MAX_GOAL_TITLE_LENGTH,
  MILESTONE_STATUSES,
  type CreateGoalRequest,
  type Currency,
  type GoalKind,
  type GoalMetric,
  type GoalPeriod,
  type MilestoneStatus,
  type UpdateGoalRequest,
} from '@vtp/shared-types';
import {
  IsIn,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
  ValidateIf,
} from 'class-validator';
import { IsCalendarDate } from '../../common/validators/is-calendar-date.js';

const AMOUNT = /^\d{1,10}(\.\d{1,2})?$/;

export class CreateGoalDto implements CreateGoalRequest {
  @ApiProperty({ enum: GOAL_KINDS })
  @IsIn(GOAL_KINDS)
  kind!: GoalKind;

  @ApiProperty({ maxLength: MAX_GOAL_TITLE_LENGTH })
  @IsString()
  @MinLength(3)
  @MaxLength(MAX_GOAL_TITLE_LENGTH)
  title!: string;

  @ApiPropertyOptional({ maxLength: MAX_GOAL_NOTE_LENGTH })
  @IsOptional()
  @IsString()
  @MaxLength(MAX_GOAL_NOTE_LENGTH)
  note?: string;

  @ApiPropertyOptional({ enum: GOAL_METRICS })
  @IsOptional()
  @IsIn(GOAL_METRICS)
  metric?: GoalMetric;

  @ApiPropertyOptional({ enum: CURRENCIES })
  @IsOptional()
  @IsIn(CURRENCIES)
  currency?: Currency;

  @ApiPropertyOptional({ enum: GOAL_PERIODS })
  @IsOptional()
  @IsIn(GOAL_PERIODS)
  period?: GoalPeriod;

  @ApiPropertyOptional({ example: '5000.00' })
  @IsOptional()
  @Matches(AMOUNT)
  target?: string;

  @ApiPropertyOptional({ example: '2027-03-31' })
  @IsOptional()
  @IsCalendarDate()
  dueOn?: string;
}

export class UpdateGoalDto implements UpdateGoalRequest {
  @ApiPropertyOptional({ maxLength: MAX_GOAL_TITLE_LENGTH })
  @IsOptional()
  @IsString()
  @MinLength(3)
  @MaxLength(MAX_GOAL_TITLE_LENGTH)
  title?: string;

  @ApiPropertyOptional({ nullable: true, maxLength: MAX_GOAL_NOTE_LENGTH })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(MAX_GOAL_NOTE_LENGTH)
  note?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @Matches(AMOUNT)
  target?: string;

  @ApiPropertyOptional({ enum: GOAL_PERIODS })
  @IsOptional()
  @IsIn(GOAL_PERIODS)
  period?: GoalPeriod;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsCalendarDate()
  dueOn?: string | null;

  @ApiPropertyOptional({ enum: MILESTONE_STATUSES })
  @IsOptional()
  @IsIn(MILESTONE_STATUSES)
  status?: MilestoneStatus;
}
