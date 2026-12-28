import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  CURRENCIES,
  SPLIT_MODES,
  type Currency,
  type SetSplitRuleRequest,
  type SplitMode,
} from '@vtp/shared-types';
import { IsIn, Matches, ValidateIf } from 'class-validator';

/** `PUT .../split-rule`: the fields of the other mode are not accepted (ADR-327). */
export class SetSplitRuleDto implements SetSplitRuleRequest {
  @ApiProperty({ enum: SPLIT_MODES })
  @IsIn(SPLIT_MODES)
  mode!: SplitMode;

  @ApiPropertyOptional({ example: '60.00', description: '`percent`: the owner share, 0 to 100' })
  @ValidateIf((o: SetSplitRuleDto) => o.mode === 'percent')
  @Matches(/^(100(\.0{1,2})?|\d{1,2}(\.\d{1,2})?)$/, {
    message: 'ownerPercent must be between 0 and 100',
  })
  ownerPercent!: string | null;

  @ApiPropertyOptional({ example: '15.00', description: '`quota`: the daily amount' })
  @ValidateIf((o: SetSplitRuleDto) => o.mode === 'quota')
  @Matches(/^(?!0+(\.0{1,2})?$)\d{1,10}(\.\d{1,2})?$/, {
    message: 'quotaAmount must look like 15.00 and be more than zero',
  })
  quotaAmount!: string | null;

  @ApiPropertyOptional({ enum: CURRENCIES })
  @ValidateIf((o: SetSplitRuleDto) => o.mode === 'quota')
  @IsIn(CURRENCIES)
  quotaCurrency!: Currency | null;
}
