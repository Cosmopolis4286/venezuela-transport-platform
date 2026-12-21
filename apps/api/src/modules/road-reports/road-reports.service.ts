import { randomUUID } from 'node:crypto';
import type { Readable } from 'node:stream';
import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import {
  ROAD_REPORT_CLEARED_FLAG,
  ROAD_REPORT_DAILY_LIMIT,
  ROAD_REPORT_TRIP_WINDOW_HOURS,
  ROAD_REPORT_LIFETIME_HOURS,
  ROAD_REPORT_PASSENGER_DAILY_LIMIT,
  ROAD_REPORT_SENSITIVE_CATEGORIES,
  type AdminRoadReport,
  type ConfirmRoadReportRequest,
  type CreateRoadReportRequest,
  type RoadReport,
  type RoadReportCategory,
  type RoadReportConfirmationKind,
  type RoadReportRoutes,
  type RoadReportShownStatus,
} from '@vtp/shared-types';
import { and, asc, desc, eq, gt, gte, inArray, isNull, lt, lte, ne, sql } from 'drizzle-orm';
import { ApiException } from '../../common/errors/api.exception.js';
import { AppConfigService } from '../../config/app-config.service.js';
import { DatabaseService } from '../../database/database.service.js';
import { FILE_STORAGE, type FileStorage } from '../../storage/file-storage.js';
import { detectDocumentType, EXTENSION_FOR } from '../../storage/file-type.js';
import { AuditService } from '../audit/audit.service.js';
import { bookings, trips } from '../bookings/bookings.schema.js';
import { users } from '../identity/identity.schema.js';
import type { Authenticated, RequestMeta } from '../identity/sessions.service.js';
import { routes } from '../network/network.schema.js';
import { memberships, organizations } from '../organizations/organizations.schema.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { roadReportConfirmations, roadReports } from './road-reports.schema.js';

const HOUR_MS = 3_600_000;
const LIST_LIMIT = 100;
/** A verified report on a route warns passengers whose trip leaves within this many hours. */
const NOTICE_HORIZON_HOURS = 48;

const notFound = () => new ApiException('NOT_FOUND', 'Road report not found', HttpStatus.NOT_FOUND);

const trimmed = (value: string | undefined) => value?.trim() || null;

type Row = typeof roadReports.$inferSelect;

export interface EvidenceUpload {
  buffer: Buffer;
  size: number;
}

export interface EvidenceFile {
  stream: Readable;
  contentType: string;
}

/** Reports about the state of the road and the service, with moderation (ADR-128). */
@Injectable()
export class RoadReportsService {
  constructor(
    private readonly database: DatabaseService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
    private readonly config: AppConfigService,
    @Inject(FILE_STORAGE) private readonly storage: FileStorage,
  ) {}

  // --- Passengers, drivers and operators -------------------------------------------------

  /** Platform staff and members of active operators: no trip needed to report (ADR-128). */
  private async isStaff(auth: Authenticated): Promise<boolean> {
    if (auth.user.platformRole) return true;
    const [membership] = await this.database.db
      .select({ userId: memberships.userId })
      .from(memberships)
      .innerJoin(organizations, eq(organizations.id, memberships.organizationId))
      .where(and(eq(memberships.userId, auth.user.id), eq(organizations.status, 'active')))
      .limit(1);
    return Boolean(membership);
  }

  /**
   * The routes a passenger may report on (ADR-187): those of their confirmed bookings whose trip
   * already left and left at most `ROAD_REPORT_TRIP_WINDOW_HOURS` ago, so they are travelling or
   * just travelled. A cancelled departure does not count.
   */
  private async travelledRoutes(userId: string): Promise<{ id: string; name: string }[]> {
    const now = new Date();
    const since = new Date(now.getTime() - ROAD_REPORT_TRIP_WINDOW_HOURS * HOUR_MS);
    return this.database.db
      .selectDistinct({ id: routes.id, name: routes.name })
      .from(bookings)
      .innerJoin(trips, eq(trips.id, bookings.tripId))
      .innerJoin(routes, eq(routes.id, trips.routeId))
      .where(
        and(
          eq(bookings.userId, userId),
          eq(bookings.status, 'confirmed'),
          ne(trips.status, 'cancelled'),
          lte(bookings.departsAt, now),
          gte(bookings.departsAt, since),
        ),
      )
      .orderBy(asc(routes.name));
  }

  /** Where this person may report: anywhere (staff) or only the routes they travelled. */
  async reportableRoutes(auth: Authenticated): Promise<RoadReportRoutes> {
    if (await this.isStaff(auth)) return { anyRoute: true, routes: [] };
    return { anyRoute: false, routes: await this.travelledRoutes(auth.user.id) };
  }

  async create(auth: Authenticated, input: CreateRoadReportRequest): Promise<RoadReport> {
    const staff = await this.isStaff(auth);
    if (!staff) {
      // A passenger reports only on a route they are travelling or just travelled (ADR-187).
      const travelled = await this.travelledRoutes(auth.user.id);
      if (travelled.length === 0) {
        throw ApiException.conflict(
          'Only people travelling now or in the last 48 hours, and active company members, can report',
          'ROAD_REPORT_NOT_ELIGIBLE',
        );
      }
      if (!input.routeId || !travelled.some((route) => route.id === input.routeId)) {
        throw ApiException.conflict(
          'Choose a route you are travelling on or travelled recently',
          'ROAD_REPORT_ROUTE_NOT_TRAVELLED',
        );
      }
    }
    const limit = staff ? ROAD_REPORT_DAILY_LIMIT : ROAD_REPORT_PASSENGER_DAILY_LIMIT;
    const since = new Date(Date.now() - 24 * HOUR_MS);
    const [counted] = await this.database.db
      .select({ today: sql<number>`count(*)::int` })
      .from(roadReports)
      .where(and(eq(roadReports.reporterUserId, auth.user.id), gt(roadReports.createdAt, since)));
    if ((counted?.today ?? 0) >= limit) {
      throw ApiException.conflict('Daily report limit reached', 'ROAD_REPORT_DAILY_LIMIT');
    }
    if (input.routeId) {
      const [route] = await this.database.db
        .select({ id: routes.id })
        .from(routes)
        .where(eq(routes.id, input.routeId));
      if (!route) throw notFound();
    }
    const now = new Date();
    const report = await this.database.db.transaction(async (tx) => {
      const [created] = await tx
        .insert(roadReports)
        .values({
          reporterUserId: auth.user.id,
          category: input.category,
          place: input.place.trim(),
          note: trimmed(input.note),
          routeId: input.routeId ?? null,
          latitude: input.latitude ?? null,
          longitude: input.longitude ?? null,
          expiresAt: new Date(now.getTime() + ROAD_REPORT_LIFETIME_HOURS * HOUR_MS),
        })
        .returning();
      await tx
        .insert(roadReportConfirmations)
        .values({ reportId: created!.id, userId: auth.user.id, kind: 'still_there' });
      return created!;
    });
    const [shown] = await this.present([report], auth.user.id);
    return shown!;
  }

  /** Active reports (pending and verified, not expired). Anyone can read; `userId` adds "mine". */
  async listActive(userId: string | null, routeId?: string): Promise<RoadReport[]> {
    const rows = (await this.activeRows(routeId)).filter(
      (row) =>
        row.status === 'verified' ||
        row.reporterUserId === userId ||
        !ROAD_REPORT_SENSITIVE_CATEGORIES.includes(row.category as RoadReportCategory),
    );
    return this.present(rows, userId);
  }

  /** The reporter attaches one photo (JPG or PNG, checked by content); a new one replaces it. */
  async attachEvidence(
    auth: Authenticated,
    id: string,
    file: EvidenceUpload | undefined,
    meta: RequestMeta,
  ): Promise<RoadReport> {
    const [row] = await this.database.db.select().from(roadReports).where(eq(roadReports.id, id));
    if (!row || row.reporterUserId !== auth.user.id) throw notFound();
    if (shownStatus(row) !== 'pending' && shownStatus(row) !== 'verified') {
      throw ApiException.conflict('The report is closed', 'ROAD_REPORT_CLOSED');
    }
    if (!file || file.size === 0) {
      throw new ApiException(
        'VALIDATION_FAILED',
        'Attach a photo in the "file" field',
        HttpStatus.BAD_REQUEST,
      );
    }
    if (file.size > this.config.get('FILE_UPLOAD_MAX_BYTES')) {
      throw new ApiException(
        'PAYLOAD_TOO_LARGE',
        'The photo is too large',
        HttpStatus.PAYLOAD_TOO_LARGE,
      );
    }
    const contentType = detectDocumentType(file.buffer);
    if (contentType !== 'image/jpeg' && contentType !== 'image/png') {
      throw new ApiException(
        'VALIDATION_FAILED',
        'Send a JPG or PNG photo',
        HttpStatus.BAD_REQUEST,
      );
    }
    const key = `road-reports/${id}/${randomUUID()}.${EXTENSION_FOR[contentType]}`;
    await this.storage.put(key, file.buffer, contentType);
    // Re-check the report state in the write itself: moderation may reject it after
    // the initial read above. Without this condition, a concurrent upload could restore
    // an evidence reference after rejection had already removed the previous photo.
    const [updated] = await this.database.db
      .update(roadReports)
      .set({ evidenceKey: key, evidenceContentType: contentType })
      .where(
        and(
          eq(roadReports.id, id),
          eq(roadReports.reporterUserId, auth.user.id),
          inArray(roadReports.status, ['pending', 'verified']),
        ),
      )
      .returning({ id: roadReports.id });
    if (!updated) {
      await this.storage.delete(key);
      throw ApiException.conflict('The report is closed', 'ROAD_REPORT_CLOSED');
    }
    if (row.evidenceKey) await this.storage.delete(row.evidenceKey);
    await this.audit.record({
      action: 'road_report.evidence_attached',
      actorUserId: auth.user.id,
      targetType: 'road_report',
      targetId: id,
      ip: meta.ip,
    });
    const [shown] = await this.present([{ ...row, evidenceKey: key }], auth.user.id);
    return shown!;
  }

  /**
   * The photo: the reporter and moderators always; everyone else only once a moderator verified
   * the report (a photo can show faces or plates, so it stays private until checked).
   */
  async evidenceFile(userId: string | null, id: string, moderator: boolean): Promise<EvidenceFile> {
    const [row] = await this.database.db.select().from(roadReports).where(eq(roadReports.id, id));
    if (!row?.evidenceKey || !row.evidenceContentType) throw notFound();
    const visible =
      moderator ||
      (userId !== null && row.reporterUserId === userId) ||
      (row.status === 'verified' && shownStatus(row) === 'verified');
    if (!visible) throw notFound();
    return {
      stream: await this.storage.read(row.evidenceKey),
      contentType: row.evidenceContentType,
    };
  }

  /** «Sigue ahí» or «ya pasó», once per person; changing your mind replaces it. */
  async confirm(
    auth: Authenticated,
    reportId: string,
    input: ConfirmRoadReportRequest,
  ): Promise<RoadReport> {
    const [row] = await this.database.db
      .select()
      .from(roadReports)
      .where(eq(roadReports.id, reportId));
    if (!row) throw notFound();
    if (shownStatus(row) !== 'pending' && shownStatus(row) !== 'verified') {
      throw ApiException.conflict('The report is closed', 'ROAD_REPORT_CLOSED');
    }
    const userId = auth.user.id;
    // Like reporting (ADR-187): a passenger confirms only on a route they are travelling or just
    // travelled; a report with no route needs any recent trip. Staff are not restricted.
    if (!(await this.isStaff(auth))) {
      const travelled = await this.travelledRoutes(userId);
      if (travelled.length === 0 || (row.routeId && !travelled.some((r) => r.id === row.routeId))) {
        throw ApiException.conflict(
          'Only people on that route can confirm',
          'ROAD_REPORT_CONFIRM_NOT_ELIGIBLE',
        );
      }
    }
    await this.database.db
      .insert(roadReportConfirmations)
      .values({ reportId, userId, kind: input.kind })
      .onConflictDoUpdate({
        target: [roadReportConfirmations.reportId, roadReportConfirmations.userId],
        set: { kind: input.kind, createdAt: new Date() },
      });
    const [shown] = await this.present([row], userId);
    return shown!;
  }

  // --- Moderation ------------------------------------------------------------------------

  async adminList(): Promise<AdminRoadReport[]> {
    const rows = await this.activeRows();
    const base = await this.present(rows, null);
    const names = await this.reporterNames(rows.map((row) => row.reporterUserId));
    const byId = new Map(rows.map((row) => [row.id, row]));
    const reports = base.map<AdminRoadReport>((report) => {
      const row = byId.get(report.id)!;
      return {
        ...report,
        reporterName: names.get(row.reporterUserId) ?? '—',
        moderationNote: row.moderationNote,
        flaggedCleared: report.cleared >= ROAD_REPORT_CLEARED_FLAG,
      };
    });
    // Probably over first, then the ones nobody checked yet, then the verified.
    const rank = (r: AdminRoadReport) => (r.flaggedCleared ? 0 : r.status === 'pending' ? 1 : 2);
    return reports.sort((a, b) => rank(a) - rank(b));
  }

  async verify(
    auth: Authenticated,
    id: string,
    note: string | undefined,
    meta: RequestMeta,
  ): Promise<void> {
    const report = await this.moderate(auth, id, 'verified', note, meta, ['pending']);
    // After the decision, outside any transaction (ADR-026): a failed push never undoes it.
    if (report.routeId) await this.warnPassengers(report);
  }

  async resolve(
    auth: Authenticated,
    id: string,
    note: string | undefined,
    meta: RequestMeta,
  ): Promise<void> {
    await this.moderate(auth, id, 'resolved', note, meta, ['pending', 'verified']);
    // Once the problem is gone the photo has no use: it goes with the report closing.
    await this.dropEvidence(id);
  }

  async reject(auth: Authenticated, id: string, note: string, meta: RequestMeta): Promise<void> {
    await this.moderate(auth, id, 'rejected', note, meta, ['pending', 'verified']);
    // A rejected report keeps no photo.
    await this.dropEvidence(id);
  }

  /** The reporter removes their own photo; the report stays. */
  async removeEvidence(auth: Authenticated, id: string, meta: RequestMeta): Promise<RoadReport> {
    const [row] = await this.database.db.select().from(roadReports).where(eq(roadReports.id, id));
    if (!row || row.reporterUserId !== auth.user.id) throw notFound();
    await this.dropEvidence(id);
    await this.audit.record({
      action: 'road_report.evidence_removed',
      actorUserId: auth.user.id,
      targetType: 'road_report',
      targetId: id,
      ip: meta.ip,
    });
    const [shown] = await this.present([{ ...row, evidenceKey: null }], auth.user.id);
    return shown!;
  }

  /** Deletes the photo file first, then the reference (a failed delete keeps it to retry). */
  private async dropEvidence(id: string): Promise<void> {
    const [row] = await this.database.db
      .select({ key: roadReports.evidenceKey })
      .from(roadReports)
      .where(eq(roadReports.id, id));
    if (!row?.key) return;
    await this.storage.delete(row.key);
    await this.database.db
      .update(roadReports)
      .set({ evidenceKey: null, evidenceContentType: null })
      .where(and(eq(roadReports.id, id), eq(roadReports.evidenceKey, row.key)));
  }

  private async moderate(
    auth: Authenticated,
    id: string,
    to: 'verified' | 'resolved' | 'rejected',
    note: string | undefined,
    meta: RequestMeta,
    from: readonly string[],
  ) {
    const now = new Date();
    const [row] = await this.database.db
      .update(roadReports)
      .set({
        status: to,
        moderatedByUserId: auth.user.id,
        moderatedAt: now,
        moderationNote: trimmed(note),
        // Verifying restarts the clock: a checked report stays up for a full period.
        ...(to === 'verified'
          ? { expiresAt: new Date(now.getTime() + ROAD_REPORT_LIFETIME_HOURS * HOUR_MS) }
          : {}),
      })
      .where(and(eq(roadReports.id, id), inArray(roadReports.status, [...from])))
      .returning({
        id: roadReports.id,
        category: roadReports.category,
        place: roadReports.place,
        routeId: roadReports.routeId,
      });
    if (!row) {
      const [exists] = await this.database.db
        .select({ id: roadReports.id })
        .from(roadReports)
        .where(eq(roadReports.id, id));
      if (!exists) throw notFound();
      throw ApiException.conflict('The report is closed', 'ROAD_REPORT_CLOSED');
    }
    await this.audit.record({
      action: `road_report.${to}`,
      actorUserId: auth.user.id,
      targetType: 'road_report',
      targetId: row.id,
      ip: meta.ip,
      metadata: { category: row.category },
    });
    return row;
  }

  /** One notice per passenger with a paid booking on an upcoming trip of the report's route. */
  private async warnPassengers(report: {
    category: string;
    place: string;
    routeId: string | null;
  }): Promise<void> {
    if (!report.routeId) return;
    const now = new Date();
    const until = new Date(now.getTime() + NOTICE_HORIZON_HOURS * HOUR_MS);
    const holders = await this.database.db
      .select({
        userId: bookings.userId,
        bookingId: bookings.id,
        routeName: routes.name,
      })
      .from(bookings)
      .innerJoin(trips, eq(trips.id, bookings.tripId))
      .innerJoin(routes, eq(routes.id, trips.routeId))
      .where(
        and(
          eq(trips.routeId, report.routeId),
          eq(trips.status, 'scheduled'),
          isNull(trips.departedAt),
          gt(trips.departsAt, now),
          lt(trips.departsAt, until),
          eq(bookings.status, 'confirmed'),
        ),
      );
    const byUser = new Map(holders.map((h) => [h.userId, h]));
    for (const [userId, holder] of byUser) {
      this.notifications.send({
        kind: 'road_report_verified',
        userIds: [userId],
        app: 'passenger',
        reference: { key: 'bookingId', id: holder.bookingId },
        text: (m) =>
          m.roadReportVerified(
            report.category as RoadReportCategory,
            report.place,
            holder.routeName,
          ),
      });
    }
  }

  // --- Reading ---------------------------------------------------------------------------

  private activeRows(routeId?: string): Promise<Row[]> {
    return this.database.db
      .select()
      .from(roadReports)
      .where(
        and(
          inArray(roadReports.status, ['pending', 'verified']),
          gt(roadReports.expiresAt, new Date()),
          routeId ? eq(roadReports.routeId, routeId) : undefined,
        ),
      )
      .orderBy(desc(roadReports.createdAt))
      .limit(LIST_LIMIT);
  }

  private async reporterNames(ids: string[]): Promise<Map<string, string>> {
    if (ids.length === 0) return new Map();
    const rows = await this.database.db
      .select({ id: users.id, firstName: users.firstName, lastName: users.lastName })
      .from(users)
      .where(inArray(users.id, ids));
    return new Map(
      rows.map((u) => [u.id, [u.firstName, u.lastName].filter(Boolean).join(' ') || '—']),
    );
  }

  private async present(rows: Row[], userId: string | null): Promise<RoadReport[]> {
    if (rows.length === 0) return [];
    const ids = rows.map((row) => row.id);
    const votes = await this.database.db
      .select()
      .from(roadReportConfirmations)
      .where(inArray(roadReportConfirmations.reportId, ids));
    const routeIds = [...new Set(rows.flatMap((row) => (row.routeId ? [row.routeId] : [])))];
    const routeRows = routeIds.length
      ? await this.database.db
          .select({ id: routes.id, name: routes.name })
          .from(routes)
          .where(inArray(routes.id, routeIds))
      : [];
    const routeNames = new Map(routeRows.map((r) => [r.id, r.name]));
    return rows.map((row) => {
      const mine = votes.find((v) => v.reportId === row.id && v.userId === userId);
      const count = (kind: RoadReportConfirmationKind) =>
        votes.filter((v) => v.reportId === row.id && v.kind === kind).length;
      return {
        id: row.id,
        category: row.category as RoadReportCategory,
        place: row.place,
        note: row.note,
        status: shownStatus(row),
        routeId: row.routeId,
        routeName: row.routeId ? (routeNames.get(row.routeId) ?? null) : null,
        latitude: row.latitude,
        longitude: row.longitude,
        hasEvidence: row.evidenceKey !== null,
        createdAt: row.createdAt.toISOString(),
        expiresAt: row.expiresAt.toISOString(),
        stillThere: count('still_there'),
        cleared: count('cleared'),
        myConfirmation: (mine?.kind as RoadReportConfirmationKind | undefined) ?? null,
        mine: userId !== null && row.reporterUserId === userId,
      };
    });
  }
}

/** The status a person sees: a pending or verified report past its time is `expired`. */
function shownStatus(row: Row): RoadReportShownStatus {
  const status = row.status as RoadReportShownStatus;
  const open = status === 'pending' || status === 'verified';
  return open && row.expiresAt.getTime() <= Date.now() ? 'expired' : status;
}
