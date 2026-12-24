import { ApiProperty } from '@nestjs/swagger';
import {
  TOURISM_KINDS,
  TOURISM_SLUG_PATTERN,
  type SaveTourismItemRequest,
  type TourismKind,
} from '@vtp/shared-types';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsObject,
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
