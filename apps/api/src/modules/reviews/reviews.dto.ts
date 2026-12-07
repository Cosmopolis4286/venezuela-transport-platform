import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  REVIEW_COMMENT_MAX,
  type HideLineReviewRequest,
  type ReviewRequest,
} from '@vtp/shared-types';
import { IsInt, IsOptional, IsString, Length, Max, Min } from 'class-validator';

export class ReviewDto implements ReviewRequest {
  @ApiProperty({ minimum: 1, maximum: 5 })
  @IsInt()
  @Min(1)
  @Max(5)
  rating!: number;

  @ApiPropertyOptional({ maxLength: REVIEW_COMMENT_MAX })
  @IsOptional()
  @IsString()
  @Length(0, REVIEW_COMMENT_MAX)
  comment?: string;
}

export class HideLineReviewDto implements HideLineReviewRequest {
  @ApiProperty({ example: 'Insultos' })
  @IsString()
  @Length(3, 300)
  reason!: string;
}
