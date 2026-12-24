import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  Res,
  StreamableFile,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import {
  TOURISM_KINDS,
  type AdminTourismBooking,
  type AdminTourismReview,
  type TourismCancellationQuote,
  type TourismReviews,
  type TourismBooking,
  type TourismDeparture,
  type TourismDepartureDetail,
  type TourismItem,
  type TourismKind,
} from '@vtp/shared-types';
import { CurrentAuth, Public, ReqMeta } from '../identity/auth.decorators.js';
import {
  CurrentOrganization,
  RequireOrganizationAccess,
  type OrganizationAccess,
} from '../organizations/organization-access.js';
import { RequirePlatformPermission } from '../identity/platform-role.guard.js';
import type { Authenticated, RequestMeta } from '../identity/sessions.service.js';
import { TourismBookingsService } from './tourism-bookings.service.js';
import { TourismPhotosService } from './tourism-photos.service.js';
import { TourismReviewsService } from './tourism-reviews.service.js';
import { TourismDeparturesService } from './tourism-departures.service.js';
import {
  CreateTourismBookingDto,
  CreateTourismReviewDto,
  HideTourismReviewDto,
  ReplyTourismReviewDto,
  RefundTourismBookingDto,
  SaveTourismDepartureDto,
  SaveTourismItemDto,
} from './tourism.dto.js';
import { TourismService } from './tourism.service.js';

/** Published tourism offers, for the public website. */
@ApiTags('tourism')
@Controller({ path: 'tourism', version: '1' })
export class TourismController {
  constructor(
    private readonly tourism: TourismService,
    private readonly departures: TourismDeparturesService,
    private readonly photos: TourismPhotosService,
    private readonly reviews: TourismReviewsService,
  ) {}

  /** An uploaded photo of an offer (ADR-265). */
  @Public()
  @Get('photos/:id')
  async photo(
    @Param('id', ParseUUIDPipe) id: string,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const file = await this.photos.file(id);
    res.set({
      'Content-Type': file.contentType,
      'Cache-Control': 'public, max-age=86400',
      'X-Content-Type-Options': 'nosniff',
    });
    return new StreamableFile(file.stream);
  }

  /** Opinions of travelers about a published offer. */
  @Public()
  @Get(':slug/reviews')
  opinions(@Param('slug') slug: string): Promise<TourismReviews> {
    return this.reviews.ofOffer(slug);
  }

  @Public()
  @Get()
  list(@Query('kind') kind?: string): Promise<TourismItem[]> {
    const value = (TOURISM_KINDS as readonly string[]).includes(kind ?? '')
      ? (kind as TourismKind)
      : undefined;
    return this.tourism.listPublic(value);
  }

  /** One departure with its offer (for the booking form). */
  @Public()
  @Get('departures/:id')
  departure(@Param('id', ParseUUIDPipe) id: string): Promise<TourismDepartureDetail> {
    return this.departures.getPublic(id);
  }

  /** Upcoming open departures, with the seats left. */
  @Public()
  @Get(':slug/departures')
  upcoming(@Param('slug') slug: string): Promise<TourismDeparture[]> {
    return this.departures.listPublic(slug);
  }

  @Public()
  @Get(':slug')
  one(@Param('slug') slug: string): Promise<TourismItem> {
    return this.tourism.getPublic(slug);
  }
}

/** Platform admins manage the offers (same permission as the landing page). */
@ApiTags('admin')
@ApiBearerAuth()
@RequirePlatformPermission('site.manage')
@Controller({ path: 'admin/tourism', version: '1' })
export class AdminTourismController {
  constructor(
    private readonly tourism: TourismService,
    private readonly departures: TourismDeparturesService,
    private readonly bookings: TourismBookingsService,
    private readonly photos: TourismPhotosService,
    private readonly reviews: TourismReviewsService,
  ) {}

  /** Shows or hides a traveler's review. */
  @Post('reviews/:reviewId/hidden')
  @HttpCode(204)
  async hideReview(
    @Param('reviewId', ParseUUIDPipe) reviewId: string,
    @Body() body: HideTourismReviewDto,
    @CurrentAuth() auth: Authenticated,
    @ReqMeta() meta: RequestMeta,
  ): Promise<void> {
    await this.reviews.setHidden(reviewId, body.hidden, auth, meta);
  }

  /** Answers a review in public (an empty text removes the answer). */
  @Put('reviews/:reviewId/reply')
  @HttpCode(204)
  async replyReview(
    @Param('reviewId', ParseUUIDPipe) reviewId: string,
    @Body() body: ReplyTourismReviewDto,
    @CurrentAuth() auth: Authenticated,
    @ReqMeta() meta: RequestMeta,
  ): Promise<void> {
    await this.reviews.reply(reviewId, body.reply, auth, meta);
  }

  @Get(':id/reviews')
  reviewsOf(@Param('id', ParseUUIDPipe) id: string): Promise<AdminTourismReview[]> {
    return this.reviews.forStaff(id);
  }

  /** Adds a photo (JPG or PNG) to the offer's gallery. */
  @Post(':id/photos')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 3 * 1024 * 1024 } }))
  uploadPhoto(
    @Param('id', ParseUUIDPipe) id: string,
    @UploadedFile() file: { buffer: Buffer; size: number } | undefined,
    @CurrentAuth() auth: Authenticated,
    @ReqMeta() meta: RequestMeta,
  ): Promise<TourismItem> {
    return this.photos.upload(id, file, auth, meta);
  }

  /** The travelers of a departure. */
  @Get('departures/:departureId/bookings')
  travelers(
    @Param('departureId', ParseUUIDPipe) departureId: string,
  ): Promise<AdminTourismBooking[]> {
    return this.bookings.ofDeparture(departureId);
  }

  @Get(':id/departures')
  departuresOf(@Param('id', ParseUUIDPipe) id: string): Promise<TourismDeparture[]> {
    return this.departures.listAll(id);
  }

  @Post(':id/departures')
  addDeparture(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: SaveTourismDepartureDto,
    @CurrentAuth() auth: Authenticated,
    @ReqMeta() meta: RequestMeta,
  ): Promise<TourismDeparture> {
    return this.departures.create(id, body, auth, meta);
  }

  @Put('departures/:departureId')
  updateDeparture(
    @Param('departureId', ParseUUIDPipe) departureId: string,
    @Body() body: SaveTourismDepartureDto,
    @CurrentAuth() auth: Authenticated,
    @ReqMeta() meta: RequestMeta,
  ): Promise<TourismDeparture> {
    return this.departures.update(departureId, body, auth, meta);
  }

  @Delete('departures/:departureId')
  @HttpCode(204)
  async removeDeparture(
    @Param('departureId', ParseUUIDPipe) departureId: string,
    @CurrentAuth() auth: Authenticated,
    @ReqMeta() meta: RequestMeta,
  ): Promise<void> {
    await this.departures.remove(departureId, auth, meta);
  }

  @Get()
  list(): Promise<TourismItem[]> {
    return this.tourism.listAll();
  }

  @Get(':id')
  one(@Param('id', ParseUUIDPipe) id: string): Promise<TourismItem> {
    return this.tourism.get(id);
  }

  @Post()
  create(
    @Body() body: SaveTourismItemDto,
    @CurrentAuth() auth: Authenticated,
    @ReqMeta() meta: RequestMeta,
  ): Promise<TourismItem> {
    return this.tourism.create(body, auth, meta);
  }

  @Put(':id')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: SaveTourismItemDto,
    @CurrentAuth() auth: Authenticated,
    @ReqMeta() meta: RequestMeta,
  ): Promise<TourismItem> {
    return this.tourism.update(id, body, auth, meta);
  }

  @Delete(':id')
  @HttpCode(204)
  async remove(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentAuth() auth: Authenticated,
    @ReqMeta() meta: RequestMeta,
  ): Promise<void> {
    await this.tourism.remove(id, auth, meta);
  }
}

/** A traveler's own tourism bookings. */
@ApiTags('tourism')
@ApiBearerAuth()
@Controller({ path: 'me/tourism-bookings', version: '1' })
export class MyTourismBookingsController {
  constructor(
    private readonly bookings: TourismBookingsService,
    private readonly reviews: TourismReviewsService,
  ) {}

  /** The traveler's opinion of a trip they paid and took (ADR-265). */
  @Post(':id/review')
  @HttpCode(200)
  async review(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: CreateTourismReviewDto,
    @CurrentAuth() auth: Authenticated,
    @ReqMeta() meta: RequestMeta,
  ): Promise<TourismBooking> {
    await this.reviews.create(auth, id, body, meta);
    return this.bookings.getMine(auth.user.id, id);
  }

  @Post()
  book(
    @Body() body: CreateTourismBookingDto,
    @CurrentAuth() auth: Authenticated,
    @ReqMeta() meta: RequestMeta,
  ): Promise<TourismBooking> {
    return this.bookings.create(auth, body, meta);
  }

  @Get()
  mine(@CurrentAuth() auth: Authenticated): Promise<TourismBooking[]> {
    return this.bookings.listMine(auth.user.id);
  }

  @Get(':id')
  one(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentAuth() auth: Authenticated,
  ): Promise<TourismBooking> {
    return this.bookings.getMine(auth.user.id, id);
  }

  /** What cancelling a paid booking would refund right now (ADR-267). */
  @Get(':id/cancellation')
  cancellation(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentAuth() auth: Authenticated,
  ): Promise<TourismCancellationQuote> {
    return this.bookings.quoteCancellation(auth, id);
  }

  @Post(':id/cancel')
  @HttpCode(200)
  cancel(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentAuth() auth: Authenticated,
    @ReqMeta() meta: RequestMeta,
  ): Promise<TourismBooking> {
    return this.bookings.cancelMine(auth, id, meta);
  }
}

/**
 * A tourism operator's own offers, departures and travelers (ADR-261). It never publishes: the
 * platform reviews every offer before it shows.
 */
@ApiTags('tourism')
@ApiBearerAuth()
@Controller({ path: 'organizations/:organizationId/tourism', version: '1' })
export class OperatorTourismController {
  constructor(
    private readonly tourism: TourismService,
    private readonly departures: TourismDeparturesService,
    private readonly bookings: TourismBookingsService,
    private readonly photos: TourismPhotosService,
    private readonly reviews: TourismReviewsService,
  ) {}

  @Get(':id/reviews')
  @RequireOrganizationAccess('organization.manage')
  reviewsOf(
    @CurrentOrganization() access: OrganizationAccess,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<AdminTourismReview[]> {
    return this.reviews.forStaff(id, access.organization.id);
  }

  @Put('reviews/:reviewId/reply')
  @HttpCode(204)
  @RequireOrganizationAccess('organization.manage')
  async replyReview(
    @CurrentOrganization() access: OrganizationAccess,
    @Param('reviewId', ParseUUIDPipe) reviewId: string,
    @Body() body: ReplyTourismReviewDto,
    @CurrentAuth() auth: Authenticated,
    @ReqMeta() meta: RequestMeta,
  ): Promise<void> {
    await this.reviews.reply(reviewId, body.reply, auth, meta, access.organization.id);
  }

  @Post(':id/photos')
  @RequireOrganizationAccess('organization.manage')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 3 * 1024 * 1024 } }))
  uploadPhoto(
    @CurrentOrganization() access: OrganizationAccess,
    @Param('id', ParseUUIDPipe) id: string,
    @UploadedFile() file: { buffer: Buffer; size: number } | undefined,
    @CurrentAuth() auth: Authenticated,
    @ReqMeta() meta: RequestMeta,
  ): Promise<TourismItem> {
    return this.photos.upload(id, file, auth, meta, access.organization.id);
  }

  @Get()
  @RequireOrganizationAccess('organization.manage')
  list(@CurrentOrganization() access: OrganizationAccess): Promise<TourismItem[]> {
    return this.tourism.listOf(access.organization.id);
  }

  @Post()
  @RequireOrganizationAccess('organization.manage')
  create(
    @CurrentOrganization() access: OrganizationAccess,
    @Body() body: SaveTourismItemDto,
    @CurrentAuth() auth: Authenticated,
    @ReqMeta() meta: RequestMeta,
  ): Promise<TourismItem> {
    return this.tourism.create(body, auth, meta, access.organization.id);
  }

  @Get('departures/:departureId/bookings')
  @RequireOrganizationAccess('organization.manage')
  travelers(
    @CurrentOrganization() access: OrganizationAccess,
    @Param('departureId', ParseUUIDPipe) departureId: string,
  ): Promise<AdminTourismBooking[]> {
    return this.bookings.ofDeparture(departureId, access.organization.id);
  }

  @Put('departures/:departureId')
  @RequireOrganizationAccess('organization.manage')
  updateDeparture(
    @CurrentOrganization() access: OrganizationAccess,
    @Param('departureId', ParseUUIDPipe) departureId: string,
    @Body() body: SaveTourismDepartureDto,
    @CurrentAuth() auth: Authenticated,
    @ReqMeta() meta: RequestMeta,
  ): Promise<TourismDeparture> {
    return this.departures.update(departureId, body, auth, meta, access.organization.id);
  }

  @Delete('departures/:departureId')
  @HttpCode(204)
  @RequireOrganizationAccess('organization.manage')
  async removeDeparture(
    @CurrentOrganization() access: OrganizationAccess,
    @Param('departureId', ParseUUIDPipe) departureId: string,
    @CurrentAuth() auth: Authenticated,
    @ReqMeta() meta: RequestMeta,
  ): Promise<void> {
    await this.departures.remove(departureId, auth, meta, access.organization.id);
  }

  @Get(':id')
  @RequireOrganizationAccess('organization.manage')
  one(
    @CurrentOrganization() access: OrganizationAccess,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<TourismItem> {
    return this.tourism.getOf(access.organization.id, id);
  }

  @Put(':id')
  @RequireOrganizationAccess('organization.manage')
  update(
    @CurrentOrganization() access: OrganizationAccess,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: SaveTourismItemDto,
    @CurrentAuth() auth: Authenticated,
    @ReqMeta() meta: RequestMeta,
  ): Promise<TourismItem> {
    return this.tourism.update(id, body, auth, meta, access.organization.id);
  }

  @Delete(':id')
  @HttpCode(204)
  @RequireOrganizationAccess('organization.manage')
  async remove(
    @CurrentOrganization() access: OrganizationAccess,
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentAuth() auth: Authenticated,
    @ReqMeta() meta: RequestMeta,
  ): Promise<void> {
    await this.tourism.remove(id, auth, meta, access.organization.id);
  }

  @Get(':id/departures')
  @RequireOrganizationAccess('organization.manage')
  departuresOf(
    @CurrentOrganization() access: OrganizationAccess,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<TourismDeparture[]> {
    return this.departures.listAll(id, access.organization.id);
  }

  @Post(':id/departures')
  @RequireOrganizationAccess('organization.manage')
  addDeparture(
    @CurrentOrganization() access: OrganizationAccess,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: SaveTourismDepartureDto,
    @CurrentAuth() auth: Authenticated,
    @ReqMeta() meta: RequestMeta,
  ): Promise<TourismDeparture> {
    return this.departures.create(id, body, auth, meta, access.organization.id);
  }
}

/** Finance cancels a paid booking and refunds it (ADR-264). */
@ApiTags('admin')
@ApiBearerAuth()
@RequirePlatformPermission('finance.manage')
@Controller({ path: 'admin/tourism-bookings', version: '1' })
export class AdminTourismRefundsController {
  constructor(private readonly bookings: TourismBookingsService) {}

  @Post(':id/refund')
  @HttpCode(204)
  async refund(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: RefundTourismBookingDto,
    @CurrentAuth() auth: Authenticated,
    @ReqMeta() meta: RequestMeta,
  ): Promise<void> {
    await this.bookings.refundPaid(id, body.refundPercent, body.seats, auth, meta);
  }
}
