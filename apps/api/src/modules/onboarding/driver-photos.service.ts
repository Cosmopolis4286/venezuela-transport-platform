import { randomUUID } from 'node:crypto';
import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import {
  rolesWith,
  type DocumentContentType,
  type DriverPhoto,
  type DriverPhotoForReview,
  type MyDriverPhoto,
  type ReviewDriverPhotoRequest,
} from '@vtp/shared-types';
import { and, desc, eq, gte, inArray, isNotNull, ne } from 'drizzle-orm';
import type { Readable } from 'node:stream';
import { ApiException } from '../../common/errors/api.exception.js';
import { AppConfigService } from '../../config/app-config.service.js';
import { DatabaseService } from '../../database/database.service.js';
import { FILE_STORAGE, type FileStorage } from '../../storage/file-storage.js';
import { detectDocumentType, EXTENSION_FOR } from '../../storage/file-type.js';
import { AuditService } from '../audit/audit.service.js';
import { bookings, trips } from '../bookings/bookings.schema.js';
import { users } from '../identity/identity.schema.js';
import type { Authenticated, RequestMeta } from '../identity/sessions.service.js';
import type { OrganizationAccess } from '../organizations/organization-access.js';
import { memberships } from '../organizations/organizations.schema.js';
import { driverPhotos, type DriverPhotoRow } from './onboarding.schema.js';

interface UploadedFile {
  buffer: Buffer;
  size: number;
}

export interface PhotoFile {
  stream: Readable;
  contentType: DocumentContentType;
}

/** A passenger sees the driver's photo from the booking until this long after the trip ends. */
const PHOTO_AFTER_TRIP_MS = 12 * 3600_000;

const notFound = () => new ApiException('NOT_FOUND', 'Photo not found', HttpStatus.NOT_FOUND);
const badRequest = (message: string) =>
  new ApiException('VALIDATION_FAILED', message, HttpStatus.BAD_REQUEST);

const toPhoto = (row: DriverPhotoRow): DriverPhoto => ({
  id: row.id,
  status: row.status,
  rejectionReason: row.rejectionReason,
  uploadedAt: row.uploadedAt.toISOString(),
  reviewedAt: row.reviewedAt?.toISOString() ?? null,
});

/**
 * Drivers' photos ("Vecino verificado", ADR-053): the driver sends a selfie, platform staff or the
 * driver's company approve it, and the passengers of the driver's paid trips see it.
 */
@Injectable()
export class DriverPhotosService {
  constructor(
    private readonly database: DatabaseService,
    private readonly audit: AuditService,
    private readonly config: AppConfigService,
    @Inject(FILE_STORAGE) private readonly storage: FileStorage,
  ) {}

  async mine(userId: string): Promise<MyDriverPhoto> {
    const rows = await this.database.db
      .select()
      .from(driverPhotos)
      .where(eq(driverPhotos.userId, userId))
      .orderBy(desc(driverPhotos.uploadedAt));
    const approved = rows.find((r) => r.status === 'approved');
    const latest = rows[0] && rows[0].status !== 'approved' ? rows[0] : undefined;
    return {
      approved: approved ? toPhoto(approved) : null,
      latest: latest ? toPhoto(latest) : null,
    };
  }

  /** Only people who drive for some organization (or with VTP) send a photo. */
  async upload(
    auth: Authenticated,
    file: UploadedFile | undefined,
    meta: RequestMeta,
  ): Promise<MyDriverPhoto> {
    const userId = auth.user.id;
    const [drives] = await this.database.db
      .select({ organizationId: memberships.organizationId })
      .from(memberships)
      .where(
        and(eq(memberships.userId, userId), inArray(memberships.role, rolesWith('trips.drive'))),
      )
      .limit(1);
    if (!drives) {
      throw new ApiException('FORBIDDEN', 'Only drivers send a photo', HttpStatus.FORBIDDEN);
    }
    if (!file || file.size === 0) throw badRequest('Attach a photo in the "file" field');
    if (file.size > this.config.get('FILE_UPLOAD_MAX_BYTES')) {
      throw new ApiException(
        'PAYLOAD_TOO_LARGE',
        'The photo is too large',
        HttpStatus.PAYLOAD_TOO_LARGE,
      );
    }
    // By content, never by the name or the type the phone says.
    const contentType = detectDocumentType(file.buffer);
    if (contentType !== 'image/jpeg' && contentType !== 'image/png') {
      throw badRequest('Send a JPG or PNG photo');
    }
    const storageKey = `driver-photos/${userId}/${randomUUID()}.${EXTENSION_FOR[contentType]}`;
    await this.storage.put(storageKey, file.buffer, contentType);
    // A photo waiting (or rejected) is replaced by the new one.
    const replaced = await this.database.db
      .delete(driverPhotos)
      .where(and(eq(driverPhotos.userId, userId), ne(driverPhotos.status, 'approved')))
      .returning({ storageKey: driverPhotos.storageKey });
    await this.database.db.insert(driverPhotos).values({ userId, storageKey, contentType });
    await this.deleteFiles(replaced.map((r) => r.storageKey));
    await this.audit.record({
      action: 'driver_photo.uploaded',
      actorUserId: userId,
      targetType: 'user',
      targetId: userId,
      ip: meta.ip,
    });
    return this.mine(userId);
  }

  /** The driver's own photo: the one in review (or rejected) if any, else the approved one. */
  async ownFile(userId: string): Promise<PhotoFile> {
    const [row] = await this.database.db
      .select()
      .from(driverPhotos)
      .where(and(eq(driverPhotos.userId, userId), isNotNull(driverPhotos.storageKey)))
      .orderBy(desc(driverPhotos.uploadedAt))
      .limit(1);
    if (!row) throw notFound();
    return this.file(row);
  }

  /** Photos waiting for review: all (platform staff) or the drivers of one organization. */
  async pending(organizationId?: string): Promise<DriverPhotoForReview[]> {
    const drivers = organizationId ? await this.driversOf(organizationId) : null;
    if (drivers && !drivers.length) return [];
    const rows = await this.database.db
      .select({ photo: driverPhotos, firstName: users.firstName, lastName: users.lastName })
      .from(driverPhotos)
      .innerJoin(users, eq(users.id, driverPhotos.userId))
      .where(
        and(
          eq(driverPhotos.status, 'pending'),
          drivers ? inArray(driverPhotos.userId, drivers) : undefined,
        ),
      )
      .orderBy(driverPhotos.uploadedAt);
    const approvedOf = new Set(
      rows.length
        ? (
            await this.database.db
              .select({ userId: driverPhotos.userId })
              .from(driverPhotos)
              .where(
                and(
                  eq(driverPhotos.status, 'approved'),
                  inArray(
                    driverPhotos.userId,
                    rows.map((r) => r.photo.userId),
                  ),
                ),
              )
          ).map((r) => r.userId)
        : [],
    );
    return rows.map(({ photo, firstName, lastName }) => ({
      ...toPhoto(photo),
      driver: { userId: photo.userId, firstName, lastName },
      replacesApproved: approvedOf.has(photo.userId),
    }));
  }

  /** A photo for its reviewer: platform staff (any) or the driver's organization. */
  async reviewFile(photoId: string, organizationId?: string): Promise<PhotoFile> {
    return this.file(await this.reviewable(photoId, organizationId));
  }

  async review(
    auth: Authenticated,
    photoId: string,
    input: ReviewDriverPhotoRequest,
    meta: RequestMeta,
    access?: OrganizationAccess,
  ): Promise<DriverPhoto> {
    const row = await this.reviewable(photoId, access?.organization.id);
    if (row.status !== 'pending') {
      throw ApiException.conflict('This photo was already reviewed', 'RELOAD_AND_RETRY');
    }
    const reason = input.reason?.trim();
    if (input.decision === 'reject' && !reason) throw badRequest('Say why it is rejected');
    const now = new Date();
    // Approved, the new photo replaces the one passengers saw; rejected, it is not kept.
    const deleted =
      input.decision === 'approve'
        ? (
            await this.database.db
              .delete(driverPhotos)
              .where(and(eq(driverPhotos.userId, row.userId), eq(driverPhotos.status, 'approved')))
              .returning({ storageKey: driverPhotos.storageKey })
          ).map((r) => r.storageKey)
        : [row.storageKey];
    const [updated] = await this.database.db
      .update(driverPhotos)
      .set({
        status: input.decision === 'approve' ? 'approved' : 'rejected',
        rejectionReason: input.decision === 'reject' ? reason! : null,
        reviewedByUserId: auth.user.id,
        reviewedAt: now,
        // A rejected photo is not kept: only its reason, for the driver.
        ...(input.decision === 'reject' ? { storageKey: null } : {}),
      })
      .where(eq(driverPhotos.id, row.id))
      .returning();
    await this.deleteFiles(deleted);
    await this.audit.record({
      action: input.decision === 'approve' ? 'driver_photo.approved' : 'driver_photo.rejected',
      actorUserId: auth.user.id,
      targetType: 'user',
      targetId: row.userId,
      ip: meta.ip,
      metadata: { photoId: row.id, organizationId: access?.organization.id },
    });
    return toPhoto(updated!);
  }

  /**
   * The approved photo of the driver of a passenger's paid booking, from when the company
   * assigns the driver until 12 hours after the trip.
   */
  async forBooking(userId: string, bookingId: string): Promise<PhotoFile> {
    const [row] = await this.database.db
      .select({ photo: driverPhotos })
      .from(bookings)
      .innerJoin(trips, eq(trips.id, bookings.tripId))
      .innerJoin(driverPhotos, eq(driverPhotos.userId, trips.driverUserId))
      .where(
        and(
          eq(bookings.id, bookingId),
          eq(bookings.userId, userId),
          eq(bookings.status, 'confirmed'),
          gte(bookings.arrivesAt, new Date(Date.now() - PHOTO_AFTER_TRIP_MS)),
          eq(driverPhotos.status, 'approved'),
        ),
      )
      .limit(1);
    if (!row) throw notFound();
    return this.file(row.photo);
  }

  private async reviewable(photoId: string, organizationId?: string): Promise<DriverPhotoRow> {
    const [row] = await this.database.db
      .select()
      .from(driverPhotos)
      .where(eq(driverPhotos.id, photoId));
    if (!row) throw notFound();
    if (organizationId && !(await this.driversOf(organizationId)).includes(row.userId)) {
      throw notFound();
    }
    return row;
  }

  /** Members of the organization whose role drives. */
  private async driversOf(organizationId: string): Promise<string[]> {
    return (
      await this.database.db
        .select({ userId: memberships.userId })
        .from(memberships)
        .where(
          and(
            eq(memberships.organizationId, organizationId),
            inArray(memberships.role, rolesWith('trips.drive')),
          ),
        )
    ).map((r) => r.userId);
  }

  private async file(row: DriverPhotoRow): Promise<PhotoFile> {
    if (!row.storageKey) throw notFound();
    return { stream: await this.storage.read(row.storageKey), contentType: row.contentType };
  }

  private async deleteFiles(keys: (string | null)[]): Promise<void> {
    for (const key of keys) if (key) await this.storage.delete(key).catch(() => undefined);
  }
}
