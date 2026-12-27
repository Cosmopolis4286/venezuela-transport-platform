import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module.js';
import { IdentityModule } from '../identity/identity.module.js';
import { FieldDevicesModule } from '../field-devices/field-devices.module.js';
import { NetworkModule } from '../network/network.module.js';
import { OrganizationsModule } from '../organizations/organizations.module.js';
import { ReferralsModule } from '../referrals/referrals.module.js';
import { TripPacksModule } from '../trip-packs/trip-packs.module.js';
import {
  AdminBookingsController,
  AdminOfflineBoardingIncidentsController,
  AdminProblemReportsController,
  BookingsController,
  OrganizationTicketsController,
  OrganizationProblemReportsController,
  OrganizationBookingsController,
  OrganizationTripsController,
} from './bookings.controller.js';
import { BookingEventsService } from './booking-events.service.js';
import { BookingSharingService } from './booking-sharing.service.js';
import { ConnectionsService } from './connections.service.js';
import { BookingsService } from './bookings.service.js';
import { SeatPicksService } from './seat-picks.service.js';
import { TicketsService } from './tickets.service.js';
import { ProblemReportsService } from './problem-reports.service.js';
import { OfflineIncidentsService } from './offline-incidents.service.js';
import { TripsService } from './trips.service.js';
import { WalkInsService } from './walk-ins.service.js';

/** Trips (one schedule on one date), seat holds, passenger lists and ticket validation. */
@Module({
  imports: [
    IdentityModule,
    AuditModule,
    OrganizationsModule,
    NetworkModule,
    FieldDevicesModule,
    TripPacksModule,
    ReferralsModule,
  ],
  controllers: [
    BookingsController,
    OrganizationBookingsController,
    OrganizationTripsController,
    OrganizationTicketsController,
    AdminBookingsController,
    AdminProblemReportsController,
    AdminOfflineBoardingIncidentsController,
    OrganizationProblemReportsController,
  ],
  providers: [
    BookingEventsService,
    OfflineIncidentsService,
    TripsService,
    BookingsService,
    ConnectionsService,
    BookingSharingService,
    SeatPicksService,
    TicketsService,
    ProblemReportsService,
    WalkInsService,
  ],
  exports: [TripsService, BookingsService, ConnectionsService],
})
export class BookingsModule {}
