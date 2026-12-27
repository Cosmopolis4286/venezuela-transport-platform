import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module.js';
import { FleetModule } from '../fleet/fleet.module.js';
import { IdentityModule } from '../identity/identity.module.js';
import { OrganizationsModule } from '../organizations/organizations.module.js';
import { NetworkImportController } from './bulk-import.controller.js';
import { NetworkImportService } from './bulk-import.service.js';
import { ClosuresController } from './closures.controller.js';
import { ClosuresService } from './closures.service.js';
import { GtfsController } from './gtfs.controller.js';
import { GtfsService } from './gtfs.service.js';
import {
  AdminRiverTransportController,
  RiverTransportController,
} from './river-transport.controller.js';
import { RiverTransportService } from './river-transport.service.js';
import { RoutesController } from './routes.controller.js';
import { RoutesService } from './routes.service.js';
import { SearchController } from './search.controller.js';
import {
  PublicRouteGeometryController,
  PublicRouteStatusController,
  RouteGeometryController,
} from './route-geometry.controller.js';
import { RouteGeometryService } from './route-geometry.service.js';
import { RouteStatusService } from './route-status.service.js';
import { SearchService } from './search.service.js';
import {
  AdminStopProposalsController,
  StopProposalsController,
} from './stop-proposals.controller.js';
import { StopProposalsService } from './stop-proposals.service.js';
import { AdminStopsController, StopsController } from './stops.controller.js';
import { StopsService } from './stops.service.js';
import {
  AdminOfficialFaresController,
  AdminZonesController,
  ZonesController,
} from './zones.controller.js';
import { OfficialFaresService } from './official-fares.service.js';
import { ZonesService } from './zones.service.js';

/**
 * The transport network: the stop catalog (platform staff), routes with fares and schedules
 * (bus companies and taxi lines) and the public departure search built on them.
 */
@Module({
  imports: [IdentityModule, AuditModule, OrganizationsModule, FleetModule],
  controllers: [
    StopsController,
    AdminStopsController,
    StopProposalsController,
    AdminStopProposalsController,
    ZonesController,
    AdminZonesController,
    AdminOfficialFaresController,
    RoutesController,
    RouteGeometryController,
    PublicRouteGeometryController,
    PublicRouteStatusController,
    RiverTransportController,
    AdminRiverTransportController,
    SearchController,
    GtfsController,
    ClosuresController,
    NetworkImportController,
  ],
  providers: [
    StopsService,
    StopProposalsService,
    ZonesService,
    RoutesService,
    RouteGeometryService,
    RouteStatusService,
    RiverTransportService,
    SearchService,
    OfficialFaresService,
    GtfsService,
    ClosuresService,
    NetworkImportService,
  ],
  exports: [StopsService, SearchService],
})
export class NetworkModule {}
