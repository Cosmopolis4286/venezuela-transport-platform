import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module.js';
import { IdentityModule } from '../identity/identity.module.js';
import { BrandService } from './brand.service.js';
import { CatalogService } from './catalog.service.js';
import {
  AdminDestinationsController,
  AdminSiteController,
  CatalogController,
  SiteController,
} from './site.controller.js';
import { SiteService } from './site.service.js';

/** Landing page, header menu and public catalog lists (ADR-116). */
@Module({
  imports: [IdentityModule, AuditModule],
  controllers: [
    SiteController,
    CatalogController,
    AdminSiteController,
    AdminDestinationsController,
  ],
  providers: [SiteService, CatalogService, BrandService],
})
export class SiteModule {}
