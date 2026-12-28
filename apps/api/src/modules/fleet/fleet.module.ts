import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module.js';
import { IdentityModule } from '../identity/identity.module.js';
import { OrganizationsModule } from '../organizations/organizations.module.js';
import { FleetController } from './fleet.controller.js';
import { FleetService } from './fleet.service.js';
import { LaunchReadinessController } from './launch-readiness.controller.js';
import { LaunchReadinessService } from './launch-readiness.service.js';
import { RcvGapsController } from './rcv-gaps.controller.js';
import { RcvGapsService } from './rcv-gaps.service.js';
import { ExpenseDuplicatesDigestService } from './expense-duplicates-digest.service.js';
import { VehicleExpensesController } from './vehicle-expenses.controller.js';
import { VehicleExpensesService } from './vehicle-expenses.service.js';
import { VehicleAdvancesController } from './vehicle-advances.controller.js';
import { VehicleAdvancesService } from './vehicle-advances.service.js';
import { VehicleSettlementsController } from './vehicle-settlements.controller.js';
import { VehicleSettlementsService } from './vehicle-settlements.service.js';
import { VehicleSplitController } from './vehicle-split.controller.js';
import { VehicleSplitService } from './vehicle-split.service.js';
import { VehiclesController } from './vehicles.controller.js';
import { VehiclesService } from './vehicles.service.js';

/** Seat layouts and the vehicles operators run. */
@Module({
  imports: [IdentityModule, AuditModule, OrganizationsModule],
  controllers: [
    FleetController,
    VehiclesController,
    VehicleExpensesController,
    VehicleSplitController,
    VehicleAdvancesController,
    VehicleSettlementsController,
    RcvGapsController,
    LaunchReadinessController,
  ],
  providers: [
    FleetService,
    VehiclesService,
    VehicleExpensesService,
    VehicleSplitService,
    VehicleAdvancesService,
    VehicleSettlementsService,
    ExpenseDuplicatesDigestService,
    RcvGapsService,
    LaunchReadinessService,
  ],
  exports: [FleetService, VehiclesService, VehicleExpensesService, VehicleSplitService],
})
export class FleetModule {}
