import { ApiProperty } from '@nestjs/swagger';
import {
  BLOCK_REASON_MAX,
  BLOCK_REASON_MIN,
  PLATFORM_ROLES,
  type BlockAccountRequest,
  type CreateAccountRequest,
  type UpdateAccountRequest,
  type PlatformRole,
  type SetPlatformRoleRequest,
} from '@vtp/shared-types';
import { Transform } from 'class-transformer';
import {
  IsIn,
  IsOptional,
  IsString,
  Length,
  MaxLength,
  MinLength,
  ValidateIf,
} from 'class-validator';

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

export class CreateAccountDto implements CreateAccountRequest {
  @ApiProperty() @IsString() @Length(1, 80) firstName!: string;
  @ApiProperty() @IsString() @Length(1, 80) lastName!: string;
  @ApiProperty({ required: false, nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(254)
  email?: string | null;
  @ApiProperty({ required: false, nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(40)
  phone?: string | null;
  @ApiProperty({ required: false, nullable: true, description: 'Empty: signs in with a code' })
  @IsOptional()
  @IsString()
  @Length(10, 128)
  password?: string | null;
}

export class UpdateAccountDto implements UpdateAccountRequest {
  @ApiProperty({ required: false }) @IsOptional() @IsString() @Length(1, 80) firstName?: string;
  @ApiProperty({ required: false }) @IsOptional() @IsString() @Length(1, 80) lastName?: string;
  @ApiProperty({ required: false, nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(254)
  email?: string | null;
  @ApiProperty({ required: false, nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(40)
  phone?: string | null;
}
