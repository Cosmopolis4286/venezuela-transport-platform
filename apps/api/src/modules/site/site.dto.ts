import { ApiProperty } from '@nestjs/swagger';
import {
  BRAND_NAME_MAX,
  BRAND_TAGLINE_MAX,
  SITE_MENU_KEYS,
  SITE_MODULE_KEYS,
  type UpdateSiteBrandRequest,
  type UpdateSiteConfigRequest,
} from '@vtp/shared-types';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsObject,
  IsString,
  MaxLength,
  MinLength,
  ValidateNested,
} from 'class-validator';

export class SiteMenuItemDto {
  @ApiProperty({ enum: SITE_MENU_KEYS })
  @IsIn(SITE_MENU_KEYS)
  key!: (typeof SITE_MENU_KEYS)[number];

  @IsBoolean()
  enabled!: boolean;

  @IsObject()
  labels!: Record<string, string>;
}

export class SiteModuleDto {
  @ApiProperty({ enum: SITE_MODULE_KEYS })
  @IsIn(SITE_MODULE_KEYS)
  key!: (typeof SITE_MODULE_KEYS)[number];

  @IsBoolean()
  enabled!: boolean;

  @IsObject()
  content!: Record<string, Record<string, string>>;
}

export class UpdateSiteConfigDto {
  @IsArray()
  @ArrayMaxSize(SITE_MENU_KEYS.length)
  @ValidateNested({ each: true })
  @Type(() => SiteMenuItemDto)
  menu!: SiteMenuItemDto[];

  @IsArray()
  @ArrayMaxSize(SITE_MODULE_KEYS.length)
  @ValidateNested({ each: true })
  @Type(() => SiteModuleDto)
  modules!: SiteModuleDto[];
}

// Keeps the DTO and the shared contract in step.
export type _Check = UpdateSiteConfigDto extends UpdateSiteConfigRequest ? true : never;

export class UpdateDestinationDto {
  @IsObject()
  content!: Record<string, { summary?: string; body?: string; image?: string }>;
}

export class UpdateSiteBrandDto {
  @ApiProperty({ example: 'Orivana', maxLength: BRAND_NAME_MAX })
  @IsString()
  @MinLength(1)
  @MaxLength(BRAND_NAME_MAX)
  name!: string;

  @ApiProperty({ example: 'Cada destino, más cerca.', maxLength: BRAND_TAGLINE_MAX })
  @IsString()
  @MaxLength(BRAND_TAGLINE_MAX)
  tagline!: string;
}

export type _CheckBrand = UpdateSiteBrandDto extends UpdateSiteBrandRequest ? true : never;
