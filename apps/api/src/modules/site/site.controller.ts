import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Put,
  Res,
  StreamableFile,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiBody, ApiConsumes, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import type {
  AdminDestinationRow,
  CatalogCompany,
  CatalogCompanyDetail,
  CatalogDestination,
  CatalogDestinationDetail,
  CatalogHome,
  CatalogRoute,
  CatalogRouteDetail,
  CatalogTerminalDetail,
  CatalogTerminal,
  SiteBrand,
  SiteConfig,
} from '@vtp/shared-types';
import { CurrentAuth, Public, ReqMeta } from '../identity/auth.decorators.js';
import { RequirePlatformPermission } from '../identity/platform-role.guard.js';
import type { Authenticated, RequestMeta } from '../identity/sessions.service.js';
import { BrandService } from './brand.service.js';
import { CatalogService } from './catalog.service.js';
import { UpdateDestinationDto, UpdateSiteBrandDto, UpdateSiteConfigDto } from './site.dto.js';
import { SiteService } from './site.service.js';

/** What the public website reads to draw its header and landing page. */
@ApiTags('site')
@Controller({ path: 'site', version: '1' })
export class SiteController {
  constructor(
    private readonly site: SiteService,
    private readonly brand: BrandService,
  ) {}

  @Public()
  @Get()
  config(): Promise<SiteConfig> {
    return this.site.config();
  }

  /** The uploaded logo (ADR-120). The address carries a version stamp, so it can be cached for long. */
  @Public()
  @Get('brand/logo')
  async logo(@Res({ passthrough: true }) res: Response): Promise<StreamableFile> {
    const file = await this.brand.logoFile();
    if (!file) throw new NotFoundException();
    res.set({
      'Content-Type': file.contentType,
      'Cache-Control': 'public, max-age=86400',
      'X-Content-Type-Options': 'nosniff',
    });
    return new StreamableFile(file.stream);
  }
}

/** Public lists for the Rutas, Destinos, Empresas and Terminales pages. */
@ApiTags('site')
@Controller({ path: 'catalog', version: '1' })
export class CatalogController {
  constructor(private readonly catalog: CatalogService) {}

  /** What the landing page shows, in one small answer the browser and CDNs may keep a while. */
  @Public()
  @Get('home')
  @Header('Cache-Control', 'public, max-age=30, stale-while-revalidate=120')
  home(): Promise<CatalogHome> {
    return this.catalog.cached('home', () => this.catalog.home());
  }

  @Public()
  @Get('routes')
  routes(): Promise<CatalogRoute[]> {
    return this.catalog.cached('routes', () => this.catalog.routes());
  }

  @Public()
  @Get('destinations')
  destinations(): Promise<CatalogDestination[]> {
    return this.catalog.cached('destinations', () => this.catalog.destinations());
  }

  @Public()
  @Get('companies')
  companies(): Promise<CatalogCompany[]> {
    return this.catalog.cached('companies', () => this.catalog.companies());
  }

  @Public()
  @Get('routes/:routeId')
  route(@Param('routeId', ParseUUIDPipe) routeId: string): Promise<CatalogRouteDetail> {
    return this.catalog.cached(`route:${routeId}`, () => this.catalog.routeDetail(routeId));
  }

  @Public()
  @Get('companies/:companyId')
  company(@Param('companyId', ParseUUIDPipe) id: string): Promise<CatalogCompanyDetail> {
    return this.catalog.cached(`company:${id}`, () => this.catalog.companyDetail(id));
  }

  @Public()
  @Get('destinations/:stopId')
  destination(@Param('stopId', ParseUUIDPipe) stopId: string): Promise<CatalogDestinationDetail> {
    return this.catalog.cached(`destination:${stopId}`, () =>
      this.catalog.destinationDetail(stopId),
    );
  }

  @Public()
  @Get('terminals')
  terminals(): Promise<CatalogTerminal[]> {
    return this.catalog.cached('terminals', () => this.catalog.terminals());
  }

  @Public()
  @Get('terminals/:stopId')
  terminal(@Param('stopId', ParseUUIDPipe) stopId: string): Promise<CatalogTerminalDetail> {
    return this.catalog.cached(`terminal:${stopId}`, () => this.catalog.terminalDetail(stopId));
  }
}

/** Platform admins edit the landing sections and the header menu. */
@ApiTags('admin')
@ApiBearerAuth()
@RequirePlatformPermission('site.manage')
@Controller({ path: 'admin/site', version: '1' })
export class AdminSiteController {
  constructor(
    private readonly site: SiteService,
    private readonly brand: BrandService,
  ) {}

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

  /** Name and tagline of the platform (ADR-120). */
  @Put('brand')
  updateBrand(
    @Body() body: UpdateSiteBrandDto,
    @CurrentAuth() auth: Authenticated,
    @ReqMeta() meta: RequestMeta,
  ): Promise<SiteBrand> {
    return this.brand.update(body, auth, meta);
  }

  /** Uploads or replaces the logo (multipart field `file`: JPG or PNG). */
  @Put('brand/logo')
  @UseInterceptors(FileInterceptor('file'))
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['file'],
      properties: { file: { type: 'string', format: 'binary' } },
    },
  })
  setLogo(
    @UploadedFile() file: { buffer: Buffer; size: number } | undefined,
    @CurrentAuth() auth: Authenticated,
    @ReqMeta() meta: RequestMeta,
  ): Promise<SiteBrand> {
    return this.brand.setLogo(file, auth, meta);
  }

  @Delete('brand/logo')
  removeLogo(@CurrentAuth() auth: Authenticated, @ReqMeta() meta: RequestMeta): Promise<SiteBrand> {
    return this.brand.removeLogo(auth, meta);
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
