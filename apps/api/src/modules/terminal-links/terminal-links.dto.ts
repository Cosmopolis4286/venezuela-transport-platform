import { ApiProperty } from '@nestjs/swagger';
import type { RequestTerminalLinkRequest } from '@vtp/shared-types';
import { IsUUID } from 'class-validator';

export class RequestTerminalLinkDto implements RequestTerminalLinkRequest {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  terminalOrganizationId!: string;
}
