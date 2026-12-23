import { Global, Module } from '@nestjs/common';
import { IdentityModule } from '../identity/identity.module.js';
import { BrlRatesAdminController, OfficialBrlRateController } from './brl-rates.controller.js';
import { BrlRatesService } from './brl-rates.service.js';
import { BRL_RATE_FETCHERS, FrankfurterFetcher, PtaxFetcher } from './brl-sources.js';

/** The official real rate, fetched automatically (ADR-227). */
@Global()
@Module({
  imports: [IdentityModule],
  controllers: [OfficialBrlRateController, BrlRatesAdminController],
  providers: [
    BrlRatesService,
    // In order: Brazil's central bank first, Frankfurter when it fails.
    { provide: BRL_RATE_FETCHERS, useValue: [new PtaxFetcher(), new FrankfurterFetcher()] },
  ],
  exports: [BrlRatesService],
})
export class BrlRatesModule {}
