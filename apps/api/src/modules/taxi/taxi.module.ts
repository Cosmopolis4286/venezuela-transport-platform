import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module.js';
import { FleetModule } from '../fleet/fleet.module.js';
import { IdentityModule } from '../identity/identity.module.js';
import { NetworkModule } from '../network/network.module.js';
import { OrganizationsModule } from '../organizations/organizations.module.js';
import { ReviewsModule } from '../reviews/reviews.module.js';
import { SettlementsModule } from '../settlements/settlements.module.js';
import { TripPacksModule } from '../trip-packs/trip-packs.module.js';
import {
  AdminDriverQualityController,
  AdminLowFaresController,
  AdminSafetyController,
  AdminTaxiController,
  TaxiController,
  TaxiDriverController,
  TaxiLineController,
  TaxiSharedController,
  TaxiTrackingController,
} from './taxi.controller.js';
import { DriverQualityService } from './driver-quality.service.js';
import { PlannerController } from './planner.controller.js';
import { PlannerService } from './planner.service.js';
import { LowFaresService } from './low-fares.service.js';
import { TaxiEventsService } from './taxi-events.service.js';
import { TaxiService } from './taxi.service.js';

/** Taxis to and from the terminals: requests, taking them, and the ride's lifecycle. */
@Module({
  imports: [
    IdentityModule,
    AuditModule,
    OrganizationsModule,
    NetworkModule,
    FleetModule,
    TripPacksModule,
    SettlementsModule,
    ReviewsModule,
  ],
  controllers: [
    TaxiController,
    TaxiDriverController,
    TaxiLineController,
    AdminTaxiController,
    TaxiTrackingController,
    TaxiSharedController,
    AdminSafetyController,
    AdminDriverQualityController,
    AdminLowFaresController,
    PlannerController,
  ],
  providers: [
    TaxiService,
    TaxiEventsService,
    DriverQualityService,
    LowFaresService,
    PlannerService,
  ],
  exports: [TaxiService],
})
export class TaxiModule {}
