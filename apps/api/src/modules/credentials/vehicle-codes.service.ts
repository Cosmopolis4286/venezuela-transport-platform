import { randomBytes } from 'node:crypto';
import { HttpStatus, Injectable } from '@nestjs/common';
import {
  VEHICLE_DOCUMENT_KINDS,
  VEHICLE_QR_PREFIX,
  todayInVenezuela,
  toNetworkIso,
  vehicleDocumentStatus,
  vehicleTokenFromQr,
  type VehicleInspection,
  type VehicleQr,
  type VehicleVerification,
} from '@vtp/shared-types';
import { and, asc, desc, eq, gte, lte, ne } from 'drizzle-orm';
import { ApiException } from '../../common/errors/api.exception.js';
import { DatabaseService } from '../../database/database.service.js';
import { AuditService } from '../audit/audit.service.js';
import { trips } from '../bookings/bookings.schema.js';
import { vehicleDocuments, vehicles } from '../fleet/fleet.schema.js';
import { users } from '../identity/identity.schema.js';
import type { RequestMeta } from '../identity/sessions.service.js';
import { routes } from '../network/network.schema.js';
import type { OrganizationAccess } from '../organizations/organization-access.js';
import { organizations } from '../organizations/organizations.schema.js';
import { TerminalLinksService } from '../terminal-links/terminal-links.service.js';
import { InspectionPhotosService } from './inspection-photos.service.js';
import { vehicleCodes, vehicleInspections } from './credentials.schema.js';
import type { RecordInspectionDto } from './credentials.dto.js';

const HOUR_MS = 3600_000;
const notFound = () =>
  new ApiException('NOT_FOUND', 'Vehicle not found for this organization', HttpStatus.NOT_FOUND);

/**
 * Vehicle QR stickers (ADR-088): they identify a registered unit and show its current state,
 * never grant anything. Created the first time the fleet manager asks for it.
 */
@Injectable()
export class VehicleCodesService {
  constructor(
    private readonly database: DatabaseService,
    private readonly audit: AuditService,
    private readonly links: TerminalLinksService,
    private readonly photos: InspectionPhotosService,
  ) {}

  private async vehicleOf(access: OrganizationAccess, vehicleId: string) {
    const [vehicle] = await this.database.db
      .select()
      .from(vehicles)
      .where(and(eq(vehicles.id, vehicleId), eq(vehicles.organizationId, access.organization.id)));
    if (!vehicle) throw notFound();
    return vehicle;
  }

  /** The vehicle's active sticker, created if it has none. */
  async sticker(
    access: OrganizationAccess,
    vehicleId: string,
    meta: RequestMeta,
    actorUserId: string,
  ): Promise<VehicleQr> {
    const vehicle = await this.vehicleOf(access, vehicleId);
    const [existing] = await this.database.db
      .select()
      .from(vehicleCodes)
      .where(and(eq(vehicleCodes.vehicleId, vehicleId), eq(vehicleCodes.status, 'active')));
    const code =
      existing ?? (await this.create(vehicle.id, access.organization.id, meta, actorUserId));
    return {
      vehicleId,
      plate: vehicle.plate,
      qr: `${VEHICLE_QR_PREFIX}${code.token}`,
      issuedAt: code.createdAt.toISOString(),
    };
  }

  /** A new sticker: the old one stops being valid (it was lost, copied or the vehicle changed hands). */
  async rotate(
    access: OrganizationAccess,
    vehicleId: string,
    meta: RequestMeta,
    actorUserId: string,
  ): Promise<VehicleQr> {
    const vehicle = await this.vehicleOf(access, vehicleId);
    await this.database.db
      .update(vehicleCodes)
      .set({ status: 'revoked', revokedAt: new Date() })
      .where(and(eq(vehicleCodes.vehicleId, vehicleId), eq(vehicleCodes.status, 'active')));
    const code = await this.create(
      vehicle.id,
      access.organization.id,
      meta,
      actorUserId,
      'rotated',
    );
    return {
      vehicleId,
      plate: vehicle.plate,
      qr: `${VEHICLE_QR_PREFIX}${code.token}`,
      issuedAt: code.createdAt.toISOString(),
    };
  }

  private async create(
    vehicleId: string,
    organizationId: string,
    meta: RequestMeta,
    actorUserId: string,
    action: 'issued' | 'rotated' = 'issued',
  ) {
    const [code] = await this.database.db
      .insert(vehicleCodes)
      .values({ vehicleId, token: randomBytes(24).toString('base64url') })
      .onConflictDoNothing()
      .returning();
    if (!code) {
      // Two requests at once: the other one created it.
      const [other] = await this.database.db
        .select()
        .from(vehicleCodes)
        .where(and(eq(vehicleCodes.vehicleId, vehicleId), eq(vehicleCodes.status, 'active')));
      return other!;
    }
    await this.audit.record({
      action: `vehicle_code.${action}`,
      actorUserId,
      targetType: 'vehicle',
      targetId: vehicleId,
      ip: meta.ip,
      metadata: { organizationId },
    });
    return code;
  }

  /**
   * Checks a scanned sticker for the reader's organization (another organization's, or one that is
   * not ours, is 404). The answer carries the state, the papers' last days without their numbers
   * and who is assigned to it around now. Every scan is audited.
   */
  async verify(
    access: OrganizationAccess | null,
    qr: string,
    readerUserId: string,
    meta: RequestMeta,
    now = Date.now(),
  ): Promise<VehicleVerification> {
    const token = vehicleTokenFromQr(qr);
    if (!token) throw notFound();
    const [row] = await this.database.db
      .select({ code: vehicleCodes, vehicle: vehicles, organization: organizations })
      .from(vehicleCodes)
      .innerJoin(vehicles, eq(vehicles.id, vehicleCodes.vehicleId))
      .innerJoin(organizations, eq(organizations.id, vehicles.organizationId))
      .where(eq(vehicleCodes.token, token));
    if (!row || (access && !(await this.links.mayRead(access, row.organization.id))))
      throw notFound();
    const crossOrganization = row.organization.id !== access?.organization.id;
    const today = todayInVenezuela();
    const docs = await this.database.db
      .select()
      .from(vehicleDocuments)
      .where(eq(vehicleDocuments.vehicleId, row.vehicle.id));
    const documents = docs
      .map((d) => ({
        kind: d.kind,
        expiresOn: d.expiresOn,
        status: vehicleDocumentStatus(d.expiresOn, today),
      }))
      .sort(
        (a, b) => VEHICLE_DOCUMENT_KINDS.indexOf(a.kind) - VEHICLE_DOCUMENT_KINDS.indexOf(b.kind),
      );
    const assigned = await this.database.db
      .select({
        routeName: routes.name,
        departsAt: trips.departsAt,
        status: trips.status,
        firstName: users.firstName,
        lastName: users.lastName,
      })
      .from(trips)
      .innerJoin(routes, eq(routes.id, trips.routeId))
      .leftJoin(users, eq(users.id, trips.driverUserId))
      .where(
        and(
          eq(trips.vehicleId, row.vehicle.id),
          ne(trips.status, 'cancelled'),
          gte(trips.departsAt, new Date(now - 12 * HOUR_MS)),
          lte(trips.departsAt, new Date(now + 24 * HOUR_MS)),
        ),
      )
      .orderBy(asc(trips.departsAt))
      .limit(10);

    const [last] = await this.database.db
      .select()
      .from(vehicleInspections)
      .where(eq(vehicleInspections.vehicleId, row.vehicle.id))
      .orderBy(desc(vehicleInspections.createdAt))
      .limit(1);

    // Only the owning organization can open the photos, so others are not told their ids.
    const lastPhotos =
      last && access && !crossOrganization
        ? ((await this.photos.idsFor([last.id])).get(last.id) ?? [])
        : [];

    let result: VehicleVerification['result'];
    if (row.code.status === 'revoked') result = 'revoked';
    else if (!row.vehicle.active || row.organization.status !== 'active') result = 'inactive';
    else if (documents.some((d) => d.status === 'expired')) result = 'documents_expired';
    else result = 'valid';

    await this.audit.record({
      action: 'vehicle_code.verified',
      actorUserId: readerUserId,
      targetType: 'vehicle',
      targetId: row.vehicle.id,
      ip: meta.ip,
      metadata: {
        organizationId: access?.organization.id ?? null,
        platformStaff: access === null,
        ownerOrganizationId: row.organization.id,
        crossOrganization,
        result,
      },
    });
    return {
      result,
      plate: row.vehicle.plate,
      label: row.vehicle.label,
      crossOrganization,
      organizationName: row.organization.tradeName ?? row.organization.legalName,
      documents,
      lastInspection: last
        ? {
            id: last.id,
            outcome: last.outcome,
            problems: last.problems,
            photoIds: lastPhotos,
            createdAt: last.createdAt.toISOString(),
          }
        : null,
      assignments: assigned.map((a) => ({
        routeName: a.routeName,
        departsAt: toNetworkIso(a.departsAt),
        status: a.status,
        driverName: a.firstName ? `${a.firstName} ${a.lastName ?? ''}`.trim() : null,
      })),
    };
  }

  /**
   * Records an inspection. The sticker proves the inspector stood at the vehicle; the answer of
   * `verify` is not repeated here. A log only: it does not block the vehicle or touch its papers.
   */
  async recordInspection(
    access: OrganizationAccess,
    input: RecordInspectionDto,
    inspectorUserId: string,
    meta: RequestMeta,
  ): Promise<VehicleInspection> {
    const token = vehicleTokenFromQr(input.qr);
    if (!token) throw notFound();
    const [row] = await this.database.db
      .select({ code: vehicleCodes, vehicle: vehicles })
      .from(vehicleCodes)
      .innerJoin(vehicles, eq(vehicles.id, vehicleCodes.vehicleId))
      .where(
        and(eq(vehicleCodes.token, token), eq(vehicles.organizationId, access.organization.id)),
      );
    if (!row) throw notFound();
    if (row.code.status === 'revoked') {
      throw ApiException.conflict('This sticker was replaced', 'VEHICLE_STICKER_REVOKED');
    }
    const problems = [...new Set(input.problems ?? [])];
    const notes = input.notes?.trim() || null;
    if (input.outcome !== 'passed' && !problems.length && !notes) {
      throw ApiException.conflict('Say what the problem is', 'INSPECTION_NEEDS_DETAIL');
    }
    const [created] = await this.database.db
      .insert(vehicleInspections)
      .values({
        vehicleId: row.vehicle.id,
        organizationId: access.organization.id,
        inspectorUserId,
        outcome: input.outcome,
        problems: input.outcome === 'passed' ? [] : problems,
        notes,
      })
      .returning();
    await this.audit.record({
      action: 'vehicle.inspected',
      actorUserId: inspectorUserId,
      targetType: 'vehicle',
      targetId: row.vehicle.id,
      ip: meta.ip,
      metadata: { organizationId: access.organization.id, outcome: input.outcome },
    });
    return this.toInspection(created!, null, []);
  }

  /** A vehicle's inspections, newest first. */
  async inspections(access: OrganizationAccess, vehicleId: string): Promise<VehicleInspection[]> {
    await this.vehicleOf(access, vehicleId);
    const rows = await this.database.db
      .select({
        inspection: vehicleInspections,
        firstName: users.firstName,
        lastName: users.lastName,
      })
      .from(vehicleInspections)
      .leftJoin(users, eq(users.id, vehicleInspections.inspectorUserId))
      .where(eq(vehicleInspections.vehicleId, vehicleId))
      .orderBy(desc(vehicleInspections.createdAt))
      .limit(100);
    const photos = await this.photos.idsFor(rows.map((r) => r.inspection.id));
    return rows.map((r) =>
      this.toInspection(
        r.inspection,
        [r.firstName, r.lastName].filter(Boolean).join(' ') || null,
        photos.get(r.inspection.id) ?? [],
      ),
    );
  }

  private toInspection(
    row: typeof vehicleInspections.$inferSelect,
    inspectorName: string | null,
    photoIds: string[],
  ): VehicleInspection {
    return {
      id: row.id,
      vehicleId: row.vehicleId,
      outcome: row.outcome,
      problems: row.problems,
      notes: row.notes,
      inspectorName,
      photoIds,
      createdAt: row.createdAt.toISOString(),
    };
  }
}
