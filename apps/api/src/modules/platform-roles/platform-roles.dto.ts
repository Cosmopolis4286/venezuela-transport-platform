import { ApiProperty } from '@nestjs/swagger';
import {
  PLATFORM_PERMISSIONS,
  type PlatformPermission,
  type SetRolePermissionsRequest,
} from '@vtp/shared-types';
import { ArrayMaxSize, IsArray, IsIn } from 'class-validator';

export class SetRolePermissionsDto implements SetRolePermissionsRequest {
  @ApiProperty({ enum: PLATFORM_PERMISSIONS, isArray: true })
  @IsArray()
  @ArrayMaxSize(PLATFORM_PERMISSIONS.length)
  @IsIn(PLATFORM_PERMISSIONS, { each: true })
  permissions!: PlatformPermission[];
}
