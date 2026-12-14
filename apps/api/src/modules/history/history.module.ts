import { Module } from '@nestjs/common';
import { IdentityModule } from '../identity/identity.module.js';
import { OrganizationsModule } from '../organizations/organizations.module.js';
import {
  AdminChangeHistoryController,
  OrganizationChangeHistoryController,
} from './history.controller.js';

/** Change history of settings that keep only their current value (ADR-098). */
@Module({
  imports: [IdentityModule, OrganizationsModule],
  controllers: [AdminChangeHistoryController, OrganizationChangeHistoryController],
})
export class HistoryModule {}
