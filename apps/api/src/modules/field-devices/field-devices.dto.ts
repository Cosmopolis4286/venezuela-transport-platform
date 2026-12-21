import { ApiProperty } from '@nestjs/swagger';
import { IsIn } from 'class-validator';

export class DecideFieldDeviceDto {
  @ApiProperty({ enum: ['approve', 'revoke'] })
  @IsIn(['approve', 'revoke'])
  decision!: 'approve' | 'revoke';
}
