import { Body, Controller, Get, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type {
  CatalogCompany,
  CatalogDestination,
  CatalogRoute,
  CatalogTerminal,
  SiteConfig,
} from '@vtp/shared-types';
import { CurrentAuth, Public, ReqMeta } from '../identity/auth.decorators.js';
import { RequirePlatformPermission } from '../identity/platform-role.guard.js';
import type { Authenticated, RequestMeta } from '../identity/sessions.service.js';
import { CatalogService } from './catalog.service.js';
import { UpdateSiteConfigDto } from './site.dto.js';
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
