import { ApiProperty } from '@nestjs/swagger';
import { SITE_MENU_KEYS, SITE_MODULE_KEYS, type UpdateSiteConfigRequest } from '@vtp/shared-types';
import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsBoolean, IsIn, IsObject, ValidateNested } from 'class-validator';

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
  content!: Record<string, { summary?: string; body?: string }>;
}
