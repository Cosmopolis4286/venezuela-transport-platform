import { ApiProperty } from '@nestjs/swagger';
import {
  TOURISM_BOOKING_MAX_SEATS,
  TOURISM_DEPARTURE_CAPACITY_MAX,
  TOURISM_DEPARTURE_STATUSES,
  TOURISM_KINDS,
  TOURISM_REVIEW_COMMENT_MAX,
  TOURISM_REVIEW_REPLY_MAX,
  TOURISM_SLUG_PATTERN,
  type CreateTourismBookingRequest,
  type SaveTourismDepartureRequest,
  type SaveTourismItemRequest,
  type TourismDepartureStatus,
  type TourismKind,
} from '@vtp/shared-types';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsISO8601,
  IsObject,
  IsUUID,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

export class SaveTourismItemDto implements SaveTourismItemRequest {
  @ApiProperty({ example: 'canon-del-rio-caroni' })
  @IsString()
  @MaxLength(80)
  @Matches(TOURISM_SLUG_PATTERN)
  slug!: string;

  @ApiProperty({ enum: TOURISM_KINDS })
  @IsIn(TOURISM_KINDS)
  kind!: TourismKind;

  @IsBoolean()
  published!: boolean;

  @IsBoolean()
  featured!: boolean;

  @IsInt()
  @Min(0)
  @Max(999)
  position!: number;

  @IsString()
  @MinLength(1)
  @MaxLength(80)
  city!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(80)
  state!: string;

  @IsOptional()
  @Matches(/^\d{1,8}(\.\d{1,2})?$/)
  priceFrom!: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  durationLabel!: string | null;

  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  @MaxLength(500, { each: true })
  gallery!: string[];

  @IsObject()
  content!: SaveTourismItemRequest['content'];
}

export class SaveTourismDepartureDto implements SaveTourismDepartureRequest {
  @IsISO8601()
  startsAt!: string;

  @IsInt()
  @Min(1)
  @Max(TOURISM_DEPARTURE_CAPACITY_MAX)
  capacity!: number;

  @IsOptional()
  @Matches(/^\d{1,8}(\.\d{1,2})?$/)
  price!: string | null;

  @IsIn(TOURISM_DEPARTURE_STATUSES)
  status!: TourismDepartureStatus;
}

export class CreateTourismBookingDto implements CreateTourismBookingRequest {
  @IsUUID()
  departureId!: string;

  @IsInt()
  @Min(1)
  @Max(TOURISM_BOOKING_MAX_SEATS)
  seats!: number;

  @IsString()
  @MinLength(2)
  @MaxLength(120)
  contactName!: string;

  @IsString()
  @MinLength(7)
  @MaxLength(30)
  contactPhone!: string;
}

export class RefundTourismBookingDto {
  /** Share of the booking sent back, 0 to 100 (0: cancel and keep the money). */
  @IsInt()
  @Min(0)
  @Max(100)
  refundPercent!: number;

  /** Seats to cancel; omitted: all. */
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(TOURISM_BOOKING_MAX_SEATS)
  seats?: number;
}

export class CreateTourismReviewDto {
  @IsInt()
  @Min(1)
  @Max(5)
  rating!: number;

  @IsOptional()
  @IsString()
  @MaxLength(TOURISM_REVIEW_COMMENT_MAX)
  comment?: string;
}

export class ReplyTourismReviewDto {
  @IsString()
  @MaxLength(TOURISM_REVIEW_REPLY_MAX)
  reply!: string;
}

export class HideTourismReviewDto {
  @IsBoolean()
  hidden!: boolean;
}
