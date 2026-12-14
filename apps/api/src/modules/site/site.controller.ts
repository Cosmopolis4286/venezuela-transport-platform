import { Body, Controller, Get, Param, ParseUUIDPipe, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type {
  AdminDestinationRow,
  CatalogCompany,
  CatalogCompanyDetail,
  CatalogDestination,
  CatalogDestinationDetail,
  CatalogRoute,
  CatalogRouteDetail,
  CatalogTerminal,
  SiteConfig,
} from '@vtp/shared-types';
import { CurrentAuth, Public, ReqMeta } from '../identity/auth.decorators.js';
import { RequirePlatformPermission } from '../identity/platform-role.guard.js';
import type { Authenticated, RequestMeta } from '../identity/sessions.service.js';
import { CatalogService } from './catalog.service.js';
import { UpdateDestinationDto, UpdateSiteConfigDto } from './site.dto.js';
import { SiteService } from './site.service.js';

/** What the public website reads to draw its header and landing page. */
@ApiTags('site')
@Controller({ path: 'site', version: '1' })
export class SiteController {
  constructor(private readonly site: SiteService) {}

  @Public()
  @Get()
  config(): Promise<SiteConfig> {
    return this.site.config();
  }
}

/** Public lists for the Rutas, Destinos, Empresas and Terminales pages. */
@ApiTags('site')
@Controller({ path: 'catalog', version: '1' })
export class CatalogController {
  constructor(private readonly catalog: CatalogService) {}

  @Public()
  @Get('routes')
  routes(): Promise<CatalogRoute[]> {
    return this.catalog.routes();
  }

  @Public()
  @Get('destinations')
  destinations(): Promise<CatalogDestination[]> {
    return this.catalog.destinations();
  }

  @Public()
  @Get('companies')
  companies(): Promise<CatalogCompany[]> {
    return this.catalog.companies();
  }

  @Public()
  @Get('routes/:routeId')
  route(@Param('routeId', ParseUUIDPipe) routeId: string): Promise<CatalogRouteDetail> {
    return this.catalog.routeDetail(routeId);
  }

  @Public()
  @Get('companies/:companyId')
  company(@Param('companyId', ParseUUIDPipe) id: string): Promise<CatalogCompanyDetail> {
    return this.catalog.companyDetail(id);
  }

  @Public()
  @Get('destinations/:stopId')
  destination(@Param('stopId', ParseUUIDPipe) stopId: string): Promise<CatalogDestinationDetail> {
    return this.catalog.destinationDetail(stopId);
  }

  @Public()
  @Get('terminals')
  terminals(): Promise<CatalogTerminal[]> {
    return this.catalog.terminals();
  }
}

/** Platform admins edit the landing sections and the header menu. */
@ApiTags('admin')
@ApiBearerAuth()
@RequirePlatformPermission('site.manage')
@Controller({ path: 'admin/site', version: '1' })
export class AdminSiteController {
  constructor(private readonly site: SiteService) {}

  @Get()
  config(): Promise<SiteConfig> {
    return this.site.config();
  }

  @Put()
  update(
    @Body() body: UpdateSiteConfigDto,
    @CurrentAuth() auth: Authenticated,
    @ReqMeta() meta: RequestMeta,
  ): Promise<SiteConfig> {
    return this.site.update(body, auth, meta);
  }
}

/** Text about each destination city, written by the platform. */
@ApiTags('admin')
@ApiBearerAuth()
@RequirePlatformPermission('site.manage')
@Controller({ path: 'admin/destinations', version: '1' })
export class AdminDestinationsController {
  constructor(private readonly catalog: CatalogService) {}

  @Get()
  list(): Promise<AdminDestinationRow[]> {
    return this.catalog.adminDestinations();
  }

  @Get(':stopId')
  one(@Param('stopId', ParseUUIDPipe) stopId: string): Promise<CatalogDestinationDetail> {
    return this.catalog.destinationDetail(stopId);
  }

  @Put(':stopId')
  update(
    @Param('stopId', ParseUUIDPipe) stopId: string,
    @Body() body: UpdateDestinationDto,
    @CurrentAuth() auth: Authenticated,
    @ReqMeta() meta: RequestMeta,
  ): Promise<CatalogDestinationDetail> {
    return this.catalog.updateDestination(stopId, body.content, auth, meta);
  }
}
