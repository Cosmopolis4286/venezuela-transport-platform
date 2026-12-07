import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type {
  AdminLineReview,
  LineReviews,
  LineReviewStatus,
  ReceivedReviews,
} from '@vtp/shared-types';
import { CurrentAuth, Public, ReqMeta } from '../identity/auth.decorators.js';
import { RequirePlatformPermission } from '../identity/platform-role.guard.js';
import type { Authenticated, RequestMeta } from '../identity/sessions.service.js';
import { HideLineReviewDto, ReviewDto } from './reviews.dto.js';
import { ReviewsService } from './reviews.service.js';

@ApiTags('reviews')
@Controller({ version: '1' })
export class ReviewsController {
  constructor(private readonly reviews: ReviewsService) {}

  /** The passenger reviews the taxi or moto line after a finished ride. */
  @ApiBearerAuth()
  @Post('me/taxi-rides/:rideId/line-review')
  @HttpCode(HttpStatus.OK)
  reviewRide(
    @CurrentAuth() auth: Authenticated,
    @Param('rideId', ParseUUIDPipe) rideId: string,
    @Body() body: ReviewDto,
  ): Promise<LineReviewStatus> {
    return this.reviews.reviewMyRide(auth.user.id, rideId, body);
  }

  /** The passenger reviews the company after a bus trip. */
  @ApiBearerAuth()
  @Post('me/bookings/:bookingId/review')
  @HttpCode(HttpStatus.OK)
  reviewBooking(
    @CurrentAuth() auth: Authenticated,
    @Param('bookingId', ParseUUIDPipe) bookingId: string,
    @Body() body: ReviewDto,
  ): Promise<LineReviewStatus> {
    return this.reviews.reviewBooking(auth.user.id, bookingId, body);
  }

  /** The driver rates the passenger of a finished ride. */
  @ApiBearerAuth()
  @Post('me/taxi/rides/:rideId/rate-passenger')
  @HttpCode(HttpStatus.NO_CONTENT)
  ratePassenger(
    @CurrentAuth() auth: Authenticated,
    @Param('rideId', ParseUUIDPipe) rideId: string,
    @Body() body: ReviewDto,
  ): Promise<void> {
    return this.reviews.ratePassenger(auth.user.id, rideId, body);
  }

  /** The driver's own stars and comments. */
  @ApiBearerAuth()
  @Get('me/taxi/reviews')
  mine(@CurrentAuth() auth: Authenticated): Promise<ReceivedReviews> {
    return this.reviews.receivedByDriver(auth.user.id);
  }

  /** Anyone can read a line's stars and anonymous comments. */
  @Public()
  @Get('lines/:organizationId/reviews')
  ofLine(@Param('organizationId', ParseUUIDPipe) organizationId: string): Promise<LineReviews> {
    return this.reviews.ofLine(organizationId);
  }
}

@ApiTags('admin')
@ApiBearerAuth()
@RequirePlatformPermission('reviews.moderate')
@Controller({ path: 'admin/line-reviews', version: '1' })
export class AdminReviewsController {
  constructor(private readonly reviews: ReviewsService) {}

  @Get()
  list(): Promise<AdminLineReview[]> {
    return this.reviews.adminList();
  }

  @Post(':reviewId/hide')
  @HttpCode(HttpStatus.NO_CONTENT)
  hide(
    @CurrentAuth() auth: Authenticated,
    @Param('reviewId', ParseUUIDPipe) reviewId: string,
    @Body() body: HideLineReviewDto,
    @ReqMeta() meta: RequestMeta,
  ): Promise<void> {
    return this.reviews.hide(auth, reviewId, body, meta);
  }

  @Post(':reviewId/unhide')
  @HttpCode(HttpStatus.NO_CONTENT)
  unhide(
    @CurrentAuth() auth: Authenticated,
    @Param('reviewId', ParseUUIDPipe) reviewId: string,
    @ReqMeta() meta: RequestMeta,
  ): Promise<void> {
    return this.reviews.unhide(auth, reviewId, meta);
  }
}
