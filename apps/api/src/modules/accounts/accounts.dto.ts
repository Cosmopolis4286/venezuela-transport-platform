import { ApiProperty } from '@nestjs/swagger';
import {
  BLOCK_REASON_MAX,
  BLOCK_REASON_MIN,
  PLATFORM_ROLES,
  type BlockAccountRequest,
  type PlatformRole,
  type SetPlatformRoleRequest,
} from '@vtp/shared-types';
import { Transform } from 'class-transformer';
import { IsIn, IsString, MaxLength, MinLength, ValidateIf } from 'class-validator';

export class BlockAccountDto implements BlockAccountRequest {
  @ApiProperty({ minLength: BLOCK_REASON_MIN, maxLength: BLOCK_REASON_MAX })
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MinLength(BLOCK_REASON_MIN)
  @MaxLength(BLOCK_REASON_MAX)
  reason!: string;
}

export class SetPlatformRoleDto implements SetPlatformRoleRequest {
  @ApiProperty({ enum: PLATFORM_ROLES, nullable: true, description: 'null takes the role away' })
  @ValidateIf((o: SetPlatformRoleDto) => o.role !== null)
  @IsIn(PLATFORM_ROLES)
  role!: PlatformRole | null;
}
