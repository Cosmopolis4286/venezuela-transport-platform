import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import type { ThrottlerStorage } from '@nestjs/throttler';
import type { ExecutionContext } from '@nestjs/common';
import {
  REDIS_THROTTLER_STORAGE,
  RedisThrottlerStorageModule,
} from './common/rate-limit/redis-throttler-storage.module.js';
import { LoggerModule } from 'nestjs-pino';
import { AppConfigModule } from './config/config.module.js';
import { AppConfigService } from './config/app-config.service.js';
import { buildLoggerParams } from './config/logger.config.js';
import { DatabaseModule } from './database/database.module.js';
import { BookingsModule } from './modules/bookings/bookings.module.js';
import { DispatchModule } from './modules/dispatch/dispatch.module.js';
import { FleetModule } from './modules/fleet/fleet.module.js';
import { AccountsModule } from './modules/accounts/accounts.module.js';
import { PlatformRolesModule } from './modules/platform-roles/platform-roles.module.js';
import { HealthModule } from './modules/health/health.module.js';
import { SupportModule } from './modules/support/support.module.js';
import { IdentityModule } from './modules/identity/identity.module.js';
import { NetworkModule } from './modules/network/network.module.js';
import { NotificationsModule } from './modules/notifications/notifications.module.js';
import { OnboardingModule } from './modules/onboarding/onboarding.module.js';
import { OrganizationsModule } from './modules/organizations/organizations.module.js';
import { PaymentsModule } from './modules/payments/payments.module.js';
import { ProposalsModule } from './modules/proposals/proposals.module.js';
import { ReferralsModule } from './modules/referrals/referrals.module.js';
import { HelpModule } from './modules/help/help.module.js';
import { SiteModule } from './modules/site/site.module.js';
import { TourismModule } from './modules/tourism/tourism.module.js';
import { TripPacksModule } from './modules/trip-packs/trip-packs.module.js';
import { RetentionModule } from './modules/retention/retention.module.js';
import { AdvancesModule } from './modules/advances/advances.module.js';
import { GoalsModule } from './modules/goals/goals.module.js';
import { ReportsModule } from './modules/reports/reports.module.js';
import { SettlementsModule } from './modules/settlements/settlements.module.js';
import { FiscalModule } from './modules/fiscal/fiscal.module.js';
import { CashSalesModule } from './modules/cash-sales/cash-sales.module.js';
import { FieldDevicesModule } from './modules/field-devices/field-devices.module.js';
import { TripClosuresModule } from './modules/trip-closures/trip-closures.module.js';
import { WaitlistModule } from './modules/waitlist/waitlist.module.js';
import { ParcelsModule } from './modules/parcels/parcels.module.js';
import { DriverToolsModule } from './modules/driver-tools/driver-tools.module.js';
import { DriverLevelsModule } from './modules/driver-levels/driver-levels.module.js';
import { ReviewsModule } from './modules/reviews/reviews.module.js';
import { RoadReportsModule } from './modules/road-reports/road-reports.module.js';
import { HistoryModule } from './modules/history/history.module.js';
import { TerminalLinksModule } from './modules/terminal-links/terminal-links.module.js';
import { CredentialsModule } from './modules/credentials/credentials.module.js';
import { TaxiModule } from './modules/taxi/taxi.module.js';
import { BcvRatesModule } from './modules/bcv-rates/bcv-rates.module.js';
import { BrlRatesModule } from './modules/brl-rates/brl-rates.module.js';
import { TelegramCoreModule } from './modules/telegram/telegram-core.module.js';
import { TelegramModule } from './modules/telegram/telegram.module.js';
import { WhatsappModule } from './modules/whatsapp/whatsapp.module.js';
import { MailModule } from './mail/mail.module.js';
import { StorageModule } from './storage/storage.module.js';

@Module({
  imports: [
    AppConfigModule,
    LoggerModule.forRootAsync({
      inject: [AppConfigService],
      useFactory: (config: AppConfigService) =>
        buildLoggerParams({ LOG_LEVEL: config.get('LOG_LEVEL'), NODE_ENV: config.get('NODE_ENV') }),
    }),
    // Redis gives every API replica a shared rate-limit counter. Without REDIS_URL,
    // the built-in in-memory store remains available for single-instance development.
    ThrottlerModule.forRootAsync({
      imports: [RedisThrottlerStorageModule],
      inject: [AppConfigService, REDIS_THROTTLER_STORAGE],
      useFactory: (config: AppConfigService, storage: ThrottlerStorage | null) => ({
        // Two buckets per IP (ADR-302): requests with a session token have a much higher limit,
        // because a terminal full of phones shares one IP and each polls or streams. The token
        // is not checked here (the auth guard does), so a forged header only buys the higher
        // limit, never an unlimited one; credential endpoints enforce their own limit on both.
        throttlers: [
          {
            name: 'default',
            ttl: config.get('RATE_LIMIT_TTL_SECONDS') * 1000,
            limit: config.get('RATE_LIMIT_MAX'),
            skipIf: hasBearerToken,
          },
          {
            name: 'signed',
            ttl: config.get('RATE_LIMIT_TTL_SECONDS') * 1000,
            limit: config.get('RATE_LIMIT_SIGNED_MAX'),
            skipIf: (context) => !hasBearerToken(context),
          },
        ],
        ...(storage ? { storage } : {}),
      }),
    }),
    DatabaseModule,
    StorageModule,
    MailModule,
    NotificationsModule,
    // Feature modules (see docs/architecture/overview.md) are registered below.
    HealthModule,
    SupportModule,
    IdentityModule,
    OrganizationsModule,
    OnboardingModule,
    CredentialsModule,
    TerminalLinksModule,
    HistoryModule,
    FleetModule,
    NetworkModule,
    BookingsModule,
    TripPacksModule,
    ProposalsModule,
    ReferralsModule,
    SiteModule,
    HelpModule,
    TourismModule,
    PaymentsModule,
    SettlementsModule,
    FiscalModule,
    CashSalesModule,
    FieldDevicesModule,
    TripClosuresModule,
    ParcelsModule,
    WaitlistModule,
    DriverToolsModule,
    ReportsModule,
    GoalsModule,
    AdvancesModule,
    DispatchModule,
    AccountsModule,
    PlatformRolesModule,
    DriverLevelsModule,
    ReviewsModule,
    RoadReportsModule,
    TaxiModule,
    BcvRatesModule,
    BrlRatesModule,
    TelegramCoreModule,
    TelegramModule,
    WhatsappModule,
    RetentionModule,
  ],
  providers: [{ provide: APP_GUARD, useClass: ThrottlerGuard }],
})
export class AppModule {}

/** The request carries a session token (checked later by the auth guard). */
function hasBearerToken(context: ExecutionContext): boolean {
  const header = context.switchToHttp().getRequest<{ headers?: Record<string, unknown> }>()
    .headers?.authorization;
  return typeof header === 'string' && /^Bearer\s+\S/i.test(header);
}
