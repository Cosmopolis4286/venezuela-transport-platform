import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module.js';
import { IdentityModule } from '../identity/identity.module.js';
import { TaxiModule } from '../taxi/taxi.module.js';
import { AccountsController } from './accounts.controller.js';
import { AccountsService } from './accounts.service.js';

@Module({
  imports: [IdentityModule, AuditModule, TaxiModule],
  controllers: [AccountsController],
  providers: [AccountsService],
})
export class AccountsModule {}
