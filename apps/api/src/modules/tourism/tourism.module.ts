import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module.js';
import { IdentityModule } from '../identity/identity.module.js';
import { OrganizationsModule } from '../organizations/organizations.module.js';
import {
  AdminTourismController,
  AdminTourismRefundsController,
  MyTourismBookingsController,
  OperatorTourismController,
  TourismController,
} from './tourism.controller.js';
import { TourismBookingsService } from './tourism-bookings.service.js';
import { TourismPhotosService } from './tourism-photos.service.js';
import { TourismReviewsService } from './tourism-reviews.service.js';
import { TourismDeparturesService } from './tourism-departures.service.js';
import { TourismService } from './tourism.service.js';

/** Tourism packages, experiences and places (ADR-117). */
@Module({
  imports: [IdentityModule, AuditModule, OrganizationsModule],
  controllers: [
    TourismController,
    AdminTourismController,
    AdminTourismRefundsController,
    MyTourismBookingsController,
    OperatorTourismController,
  ],
  providers: [
    TourismService,
    TourismDeparturesService,
    TourismBookingsService,
    TourismPhotosService,
    TourismReviewsService,
  ],
  exports: [TourismBookingsService],
})
export class TourismModule {}
