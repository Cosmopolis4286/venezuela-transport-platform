import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ROAD_REPORT_CATEGORIES,
  ROAD_REPORT_CONFIRMATION_KINDS,
  ROAD_REPORT_NOTE_MAX,
  ROAD_REPORT_PLACE_MAX,
  type ConfirmRoadReportRequest,
  type CreateRoadReportRequest,
  type ModerateRoadReportRequest,
  type RoadReportCategory,
  type RoadReportConfirmationKind,
} from '@vtp/shared-types';
import {
  IsIn,
  IsLatitude,
  IsLongitude,
  IsOptional,
  IsString,
  IsUUID,
  Length,
} from 'class-validator';

export class CreateRoadReportDto implements CreateRoadReportRequest {
  @ApiProperty({ enum: ROAD_REPORT_CATEGORIES })
  @IsIn(ROAD_REPORT_CATEGORIES)
  category!: RoadReportCategory;

  @ApiProperty({ maxLength: ROAD_REPORT_PLACE_MAX })
  @IsString()
  @Length(3, ROAD_REPORT_PLACE_MAX)
  place!: string;

  @ApiPropertyOptional({ maxLength: ROAD_REPORT_NOTE_MAX })
  @IsOptional()
  @IsString()
  @Length(0, ROAD_REPORT_NOTE_MAX)
  note?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  routeId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsLatitude()
  latitude?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsLongitude()
  longitude?: number;
}

export class ConfirmRoadReportDto implements ConfirmRoadReportRequest {
  @ApiProperty({ enum: ROAD_REPORT_CONFIRMATION_KINDS })
  @IsIn(ROAD_REPORT_CONFIRMATION_KINDS)
  kind!: RoadReportConfirmationKind;
}

export class ModerateRoadReportDto implements ModerateRoadReportRequest {
  @ApiPropertyOptional({ maxLength: ROAD_REPORT_NOTE_MAX })
  @IsOptional()
  @IsString()
  @Length(0, ROAD_REPORT_NOTE_MAX)
  note?: string;
}

/** Discarding a report needs a reason the reporter's colleagues can read. */
export class RejectRoadReportDto {
  @ApiProperty({ maxLength: ROAD_REPORT_NOTE_MAX })
  @IsString()
  @Length(3, ROAD_REPORT_NOTE_MAX)
  note!: string;
}
