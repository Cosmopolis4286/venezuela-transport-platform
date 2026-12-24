import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsISO8601,
  IsObject,
  IsOptional,
  IsString,
  Matches,
} from 'class-validator';
import { HELP_AUDIENCES, HELP_KINDS, type HelpAudience, type HelpKind } from '@vtp/shared-types';

export class HelpEntryDto {
  @IsIn(HELP_KINDS)
  kind!: HelpKind;

  @IsArray()
  @ArrayMaxSize(HELP_AUDIENCES.length)
  @IsIn(HELP_AUDIENCES, { each: true })
  audiences!: HelpAudience[];

  @IsBoolean()
  published!: boolean;

  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}(-\d{2})?$/)
  date?: string | null;

  @IsOptional()
  @IsISO8601()
  publishAt?: string | null;

  @IsOptional()
  @IsBoolean()
  notify?: boolean;

  /** `{ es: { title, body }, en?: …, 'pt-BR'?: … }`; cleaned by the service. */
  @IsObject()
  content!: Record<string, { title?: string; body?: string }>;
}
