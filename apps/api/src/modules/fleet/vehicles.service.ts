import { randomUUID } from 'node:crypto';
import type { Readable } from 'node:stream';
import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import {
  modesFor,
  normalizeAmenities,
  normalizePlate,
  plateProblem,
  runsRoutes,
  todayInVenezuela,
  VEHICLE_YEAR_MIN,
  VEHICLE_DOCUMENT_KINDS,
  vehicleDocumentStatus,
  worstDocumentStatus,
  type FleetSummary,
  type FleetVehicle,
  type OutOfServiceReport,
  type TransportMode,
  type VehicleImportLine,
  type VehicleImportResult,
  type VehicleImportRow,
  type SetVehicleAvailabilityRequest,
  type VehicleListQuery,
  type VehicleAvailabilityEntry,
  type VehicleDocumentInput,
  type VehicleDocumentKind,
  type VehicleInput,
} from '@vtp/shared-types';
import { and, asc, desc, eq, inArray, lt, ne } from 'drizzle-orm';
import { ApiException } from '../../common/errors/api.exception.js';
import { AppConfigService } from '../../config/app-config.service.js';
import { DatabaseService } from '../../database/database.service.js';
import { FILE_STORAGE, type FileStorage } from '../../storage/file-storage.js';
import { detectDocumentType, EXTENSION_FOR } from '../../storage/file-type.js';
import { AuditService } from '../audit/audit.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { memberships } from '../organizations/organizations.schema.js';
import { users } from '../identity/identity.schema.js';
import type { Authenticated, RequestMeta } from '../identity/sessions.service.js';
import type { OrganizationAccess } from '../organizations/organization-access.js';
import {
  seatLayouts,
  vehicleAvailabilityLog,
  vehicleDocuments,
  vehicles,
  type VehicleDocumentRow,
  type VehicleRow,
} from './fleet.schema.js';
import { assertRiverTransportEnabled } from '../network/river-transport.js';
import { FleetService } from './fleet.service.js';
import { downtimeBetween, monthBounds, toDays } from './out-of-service.js';

const notFound = () => new ApiException('NOT_FOUND', 'Vehicle not found', HttpStatus.NOT_FOUND);
const motorcycleWithLayout = () =>
  ApiException.conflict('A motorcycle has no seat map', 'MOTORCYCLE_ONE_PASSENGER');

const isUniqueViolation = (error: unknown) => {
  const cause = (error as { cause?: { code?: string } }).cause ?? error;
  return (cause as { code?: string }).code === '23505';
};

@Injectable()
export class VehiclesService {
  constructor(
    private readonly database: DatabaseService,
    private readonly audit: AuditService,
    private readonly layouts: FleetService,
    private readonly notifications: NotificationsService,
    private readonly config: AppConfigService,
    @Inject(FILE_STORAGE) private readonly storage: FileStorage,
  ) {}

  async list(organizationId: string): Promise<FleetVehicle[]> {
    const rows = await this.database.db
      .select({ vehicle: vehicles, layout: layoutColumns, owner: ownerColumns })
      .from(vehicles)
      .leftJoin(seatLayouts, eq(seatLayouts.id, vehicles.seatLayoutId))
      .leftJoin(users, eq(users.id, vehicles.ownerUserId))
      .where(eq(vehicles.organizationId, organizationId))
      .orderBy(asc(vehicles.plate));
    const docs = rows.length
      ? await this.database.db
          .select()
          .from(vehicleDocuments)
          .where(
            inArray(
              vehicleDocuments.vehicleId,
              rows.map((r) => r.vehicle.id),
            ),
          )
      : [];
    const today = todayInVenezuela();
    return rows.map(({ vehicle, layout, owner }) =>
      toVehicle(
        vehicle,
        layout,
        owner?.userId ? owner : null,
        docs.filter((d) => d.vehicleId === vehicle.id),
        today,
      ),
    );
  }

  /**
   * The fleet narrowed by `q` (plate, name or owner) and one `filter` (ADR-195). Filtering happens
   * over the list already loaded: a fleet has tens of vehicles, so there is no pagination.
   */
  async search(
    organizationId: string,
    needsPolicy: boolean,
    query: VehicleListQuery,
  ): Promise<FleetVehicle[]> {
    const all = await this.list(organizationId);
    const term = query.q?.trim().toLowerCase();
    return all.filter((vehicle) => {
      // Archived vehicles only appear when asked for (ADR-197).
      if (vehicle.archived !== (query.filter === 'archived')) return false;
      if (term) {
        const haystack = [
          vehicle.plate,
          vehicle.label,
          vehicle.owner?.firstName,
          vehicle.owner?.lastName,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(term) && !haystack.includes(term.replace(/[\s.-]/g, ''))) {
          return false;
        }
      }
      switch (query.filter) {
        case 'available':
          return vehicle.active && vehicle.availability === 'available';
        case 'unavailable':
          return vehicle.active && vehicle.availability !== 'available';
        case 'inactive':
          return !vehicle.active;
        case 'documents':
          return vehicle.active && vehicle.documentAlert !== null;
        case 'no_policy':
          return lacksPolicy(vehicle, needsPolicy);
        default:
          return true;
      }
    });
  }

  /** The counters on top of the fleet page. */
  async summary(organizationId: string, needsPolicy: boolean): Promise<FleetSummary> {
    const everything = await this.list(organizationId);
    const all = everything.filter((v) => !v.archived);
    const active = all.filter((v) => v.active);
    return {
      total: all.length,
      archived: everything.length - all.length,
      available: active.filter((v) => v.availability === 'available').length,
      breakdown: active.filter((v) => v.availability === 'breakdown').length,
      maintenance: active.filter((v) => v.availability === 'maintenance').length,
      inactive: all.length - active.length,
      documentsExpired: active.filter((v) => v.documentAlert === 'expired').length,
      documentsExpiring: active.filter((v) => v.documentAlert === 'expiring').length,
      withoutPolicy: all.filter((v) => lacksPolicy(v, needsPolicy)).length,
    };
  }

  /**
   * Days each vehicle spent broken down or in maintenance during `month` (`YYYY-MM`, Venezuelan
   * time; this month by default), from the log of state changes (ADR-197). The current month is
   * counted up to now.
   */
  async outOfService(organizationId: string, month?: string): Promise<OutOfServiceReport> {
    const wanted = month ?? todayInVenezuela().slice(0, 7);
    const bounds = monthBounds(wanted);
    const now = new Date();
    const end = bounds.end < now ? bounds.end : now;
    const elapsedDays =
      end <= bounds.start ? 0 : Math.ceil((end.getTime() - bounds.start.getTime()) / 86_400_000);
    const fleet = await this.database.db
      .select({ id: vehicles.id, plate: vehicles.plate, label: vehicles.label })
      .from(vehicles)
      .where(eq(vehicles.organizationId, organizationId))
      .orderBy(asc(vehicles.plate));
    const log =
      fleet.length && elapsedDays > 0
        ? await this.database.db
            .select({
              vehicleId: vehicleAvailabilityLog.vehicleId,
              availability: vehicleAvailabilityLog.availability,
              at: vehicleAvailabilityLog.createdAt,
            })
            .from(vehicleAvailabilityLog)
            .where(
              and(
                inArray(
                  vehicleAvailabilityLog.vehicleId,
                  fleet.map((v) => v.id),
                ),
                lt(vehicleAvailabilityLog.createdAt, end),
              ),
            )
            .orderBy(asc(vehicleAvailabilityLog.createdAt))
        : [];
    const rows = fleet
      .map((vehicle) => {
        const points = log.filter((entry) => entry.vehicleId === vehicle.id);
        const down = downtimeBetween(points, bounds.start, end);
        return {
          vehicleId: vehicle.id,
          plate: vehicle.plate,
          label: vehicle.label,
          breakdownDays: toDays(down.breakdownMs),
          maintenanceDays: toDays(down.maintenanceMs),
          totalDays: toDays(down.breakdownMs + down.maintenanceMs),
          stops: down.stops,
        };
      })
      .filter((row) => row.totalDays > 0 || row.stops > 0)
      .sort((a, b) => b.totalDays - a.totalDays || a.plate.localeCompare(b.plate));
    return {
      month: wanted,
      elapsedDays,
      vehicles: rows,
      totalDays: Math.round(rows.reduce((sum, r) => sum + r.totalDays, 0) * 10) / 10,
    };
  }

  /**
   * Registers many vehicles at once (a fleet that arrives as a spreadsheet). Each line is
   * independent: a repeated plate or a bad line is reported and the rest are created (ADR-197).
   */
  async importMany(
    access: OrganizationAccess,
    rows: VehicleImportRow[],
    actor: Authenticated,
    meta: RequestMeta,
  ): Promise<VehicleImportResult> {
    const lines: VehicleImportLine[] = [];
    const seen = new Set<string>();
    for (const row of rows) {
      const plate = normalizePlate(row.plate ?? '');
      const problem = plateProblem(plate) ?? this.importProblem(row);
      if (problem) {
        lines.push({ plate: row.plate, status: 'invalid', message: problem });
      } else if (seen.has(plate)) {
        lines.push({
          plate,
          status: 'duplicate',
          message: 'La placa está repetida en la lista.',
        });
      } else {
        seen.add(plate);
        try {
          await this.create(access, { ...row, plate }, actor, meta);
          lines.push({ plate, status: 'created', message: null });
        } catch (error) {
          if (error instanceof ApiException && error.reason === 'VEHICLE_PLATE_TAKEN') {
            lines.push({
              plate,
              status: 'duplicate',
              message: 'Ya hay un vehículo con esa placa.',
            });
          } else {
            throw error;
          }
        }
      }
    }
    return { created: lines.filter((l) => l.status === 'created').length, lines };
  }

  private importProblem(row: VehicleImportRow): string | null {
    if (
      row.year !== undefined &&
      row.year !== null &&
      (row.year < VEHICLE_YEAR_MIN || row.year > new Date().getFullYear() + 1)
    )
      return 'El año no es válido.';
    return null;
  }

  /** One vehicle of the organization, or 404. */
  detail(organizationId: string, vehicleId: string): Promise<FleetVehicle> {
    return this.get(organizationId, vehicleId);
  }

  /** Saves (or replaces) one document of a vehicle with its number and last valid day. */
  async setDocument(
    access: OrganizationAccess,
    vehicleId: string,
    kind: VehicleDocumentKind,
    input: VehicleDocumentInput,
    actor: Authenticated,
    meta: RequestMeta,
  ): Promise<FleetVehicle> {
    const vehicle = await this.require(access.organization.id, vehicleId);
    const number = input.number.trim();
    if (!number) {
      throw new ApiException(
        'VALIDATION_FAILED',
        'Write the document number',
        HttpStatus.BAD_REQUEST,
      );
    }
    const values = { number, expiresOn: input.expiresOn, updatedByUserId: actor.user.id };
    await this.database.db
      .insert(vehicleDocuments)
      .values({ vehicleId, kind, ...values })
      .onConflictDoUpdate({
        target: [vehicleDocuments.vehicleId, vehicleDocuments.kind],
        set: { ...values, updatedAt: new Date() },
      });
    await this.record('vehicle.document_set', vehicle, actor, meta, {
      kind,
      expiresOn: input.expiresOn,
    });
    return this.get(access.organization.id, vehicleId);
  }

  /** The scan or photo of a paper already registered (JPG, PNG or PDF, checked by content). */
  async attachDocumentFile(
    access: OrganizationAccess,
    vehicleId: string,
    kind: VehicleDocumentKind,
    file: DocumentUpload | undefined,
    actor: Authenticated,
    meta: RequestMeta,
  ): Promise<FleetVehicle> {
    const vehicle = await this.require(access.organization.id, vehicleId);
    const [row] = await this.database.db
      .select()
      .from(vehicleDocuments)
      .where(and(eq(vehicleDocuments.vehicleId, vehicleId), eq(vehicleDocuments.kind, kind)));
    if (!row) {
      throw new ApiException(
        'NOT_FOUND',
        'Register the document first (number and expiry)',
        HttpStatus.NOT_FOUND,
      );
    }
    if (!file || file.size === 0) {
      throw new ApiException(
        'VALIDATION_FAILED',
        'Attach the file in the "file" field',
        HttpStatus.BAD_REQUEST,
      );
    }
    if (file.size > this.config.get('FILE_UPLOAD_MAX_BYTES')) {
      throw new ApiException(
        'PAYLOAD_TOO_LARGE',
        'The file is too large',
        HttpStatus.PAYLOAD_TOO_LARGE,
      );
    }
    const contentType = detectDocumentType(file.buffer);
    if (!contentType) {
      throw new ApiException(
        'VALIDATION_FAILED',
        'Send a JPG, PNG or PDF file',
        HttpStatus.BAD_REQUEST,
      );
    }
    const key = `vehicle-documents/${vehicleId}/${kind}/${randomUUID()}.${EXTENSION_FOR[contentType]}`;
    await this.storage.put(key, file.buffer, contentType);
    await this.database.db
      .update(vehicleDocuments)
      .set({ fileKey: key, fileContentType: contentType, updatedByUserId: actor.user.id })
      .where(and(eq(vehicleDocuments.vehicleId, vehicleId), eq(vehicleDocuments.kind, kind)));
    if (row.fileKey) await this.storage.delete(row.fileKey).catch(() => undefined);
    await this.record('vehicle.document_file_attached', vehicle, actor, meta, { kind });
    return this.get(access.organization.id, vehicleId);
  }

  /** The file of a paper, for any member of the operator or platform staff with credential access. */
  async documentFile(
    organizationId: string,
    vehicleId: string,
    kind: VehicleDocumentKind,
  ): Promise<{ stream: Readable; contentType: string }> {
    await this.require(organizationId, vehicleId);
    const [row] = await this.database.db
      .select()
      .from(vehicleDocuments)
      .where(and(eq(vehicleDocuments.vehicleId, vehicleId), eq(vehicleDocuments.kind, kind)));
    if (!row?.fileKey || !row.fileContentType) throw notFound();
    return { stream: await this.storage.read(row.fileKey), contentType: row.fileContentType };
  }

  async removeDocument(
    access: OrganizationAccess,
    vehicleId: string,
    kind: VehicleDocumentKind,
    actor: Authenticated,
    meta: RequestMeta,
  ): Promise<FleetVehicle> {
    const vehicle = await this.require(access.organization.id, vehicleId);
    const [existing] = await this.database.db
      .select({ fileKey: vehicleDocuments.fileKey })
      .from(vehicleDocuments)
      .where(and(eq(vehicleDocuments.vehicleId, vehicleId), eq(vehicleDocuments.kind, kind)));
    if (existing?.fileKey) await this.storage.delete(existing.fileKey).catch(() => undefined);
    await this.database.db
      .delete(vehicleDocuments)
      .where(and(eq(vehicleDocuments.vehicleId, vehicleId), eq(vehicleDocuments.kind, kind)));
    await this.record('vehicle.document_removed', vehicle, actor, meta, { kind });
    return this.get(access.organization.id, vehicleId);
  }

  async create(
    access: OrganizationAccess,
    input: VehicleInput,
    actor: Authenticated,
    meta: RequestMeta,
  ): Promise<FleetVehicle> {
    if (!runsRoutes(access.organization.type)) {
      throw ApiException.conflict(
        'Only bus companies, taxi lines and motorcycle taxi lines have vehicles',
        'ORGANIZATION_TYPE_NOT_ALLOWED',
      );
    }
    const allowed = modesFor(access.organization.type);
    const mode = input.mode ?? allowed[0]!;
    if (!allowed.includes(mode)) {
      throw ApiException.conflict(
        'This organization does not run that kind of vehicle',
        'TRANSPORT_MODE_NOT_ALLOWED',
      );
    }
    if (mode === 'motorcycle' && input.seatLayoutId) throw motorcycleWithLayout();
    if (mode === 'boat') await assertRiverTransportEnabled(this.database.db);
    if (mode !== 'boat') assertBoatOnly(input);
    const values = await this.values(access.organization.id, input, mode);
    const row = await this.save(() =>
      this.database.db
        .insert(vehicles)
        .values({ plate: values.plate!, ...values, mode, organizationId: access.organization.id })
        .returning(),
    );
    await this.record('vehicle.created', row, actor, meta);
    return this.get(access.organization.id, row.id);
  }

  async update(
    access: OrganizationAccess,
    vehicleId: string,
    input: Partial<Omit<VehicleInput, 'mode'>>,
    actor: Authenticated,
    meta: RequestMeta,
  ): Promise<FleetVehicle> {
    const current = await this.require(access.organization.id, vehicleId);
    if (current.mode === 'motorcycle' && input.seatLayoutId) throw motorcycleWithLayout();
    if (current.mode !== 'boat') assertBoatOnly(input);
    const values = await this.values(access.organization.id, input, current.mode);
    const row = await this.save(() =>
      this.database.db
        .update(vehicles)
        .set({ ...values, updatedAt: new Date() })
        .where(eq(vehicles.id, vehicleId))
        .returning(),
    );
    await this.record('vehicle.updated', row, actor, meta, { changed: Object.keys(values) });
    return this.get(access.organization.id, row.id);
  }

  /**
   * Marks a vehicle available, broken down or in maintenance (ADR-146). A vehicle that stops
   * running needs a reason; trips it already has are not touched: the dispatcher reassigns them.
   * Every change is logged for the history and the days out of service.
   */
  async setAvailability(
    access: OrganizationAccess,
    vehicleId: string,
    input: SetVehicleAvailabilityRequest,
    actor: Authenticated,
    meta: RequestMeta,
  ): Promise<FleetVehicle> {
    const current = await this.require(access.organization.id, vehicleId);
    const note = input.note?.trim() || null;
    if (input.availability !== 'available' && !note) {
      throw new ApiException(
        'VALIDATION_FAILED',
        'Write what happened to the vehicle',
        HttpStatus.BAD_REQUEST,
      );
    }
    if (current.availability === input.availability && current.availabilityNote === note) {
      return this.get(access.organization.id, vehicleId);
    }
    const now = new Date();
    const row = await this.database.db.transaction(async (tx) => {
      const [updated] = await tx
        .update(vehicles)
        .set({
          availability: input.availability,
          availabilitySince:
            current.availability === input.availability ? current.availabilitySince : now,
          availabilityNote: note,
          updatedAt: now,
        })
        .where(eq(vehicles.id, vehicleId))
        .returning();
      await tx.insert(vehicleAvailabilityLog).values({
        vehicleId,
        availability: input.availability,
        note,
        actorUserId: actor.user.id,
      });
      return updated!;
    });
    await this.record('vehicle.availability_changed', row, actor, meta, {
      from: current.availability,
      to: input.availability,
    });
    if (input.availability !== 'available' && current.availability === 'available') {
      await this.warnOwners(row, input.availability === 'breakdown', note ?? '', actor.user.id);
    }
    return this.get(access.organization.id, row.id);
  }

  /**
   * A vehicle stopped running: the company's owners and administrators (and the independent
   * driver it belongs to) hear about it, except whoever made the change (ADR-150). Sent after the
   * change, never inside its transaction.
   */
  private async warnOwners(
    vehicle: VehicleRow,
    breakdown: boolean,
    note: string,
    actorUserId: string,
  ): Promise<void> {
    const people = await this.database.db
      .select({ userId: memberships.userId })
      .from(memberships)
      .where(
        and(
          eq(memberships.organizationId, vehicle.organizationId),
          inArray(memberships.role, ['owner', 'admin']),
          ne(memberships.userId, actorUserId),
        ),
      );
    const userIds = new Set(people.map((p) => p.userId));
    if (vehicle.ownerUserId && vehicle.ownerUserId !== actorUserId)
      userIds.add(vehicle.ownerUserId);
    if (!userIds.size) return;
    this.notifications.send({
      kind: 'vehicle_unavailable',
      userIds: [...userIds],
      app: 'transport',
      email: false,
      reference: { key: 'organizationId', id: vehicle.organizationId },
      text: (m) => m.vehicleUnavailable(vehicle.plate, breakdown, note),
    });
  }

  /** Changes of state of one vehicle, newest first, with the days spent in each. */
  async availabilityHistory(
    organizationId: string,
    vehicleId: string,
  ): Promise<VehicleAvailabilityEntry[]> {
    await this.require(organizationId, vehicleId);
    const rows = await this.database.db
      .select({
        id: vehicleAvailabilityLog.id,
        availability: vehicleAvailabilityLog.availability,
        note: vehicleAvailabilityLog.note,
        at: vehicleAvailabilityLog.createdAt,
        firstName: users.firstName,
        lastName: users.lastName,
      })
      .from(vehicleAvailabilityLog)
      .leftJoin(users, eq(users.id, vehicleAvailabilityLog.actorUserId))
      .where(eq(vehicleAvailabilityLog.vehicleId, vehicleId))
      .orderBy(desc(vehicleAvailabilityLog.createdAt))
      .limit(100);
    return rows.map((row, index) => {
      // Newest first: the entry before this one in the list is the next change in time.
      const until = index === 0 ? new Date() : rows[index - 1]!.at;
      return {
        id: row.id,
        availability: row.availability,
        note: row.note,
        by:
          row.firstName || row.lastName
            ? { firstName: row.firstName, lastName: row.lastName }
            : null,
        at: row.at.toISOString(),
        days: Math.max(0, Math.floor((until.getTime() - row.at.getTime()) / 86_400_000)),
      };
    });
  }

  /** The organization's vehicle, or 404. Used by dispatch. */
  async require(organizationId: string, vehicleId: string): Promise<VehicleRow> {
    const [vehicle] = await this.database.db
      .select()
      .from(vehicles)
      .where(and(eq(vehicles.id, vehicleId), eq(vehicles.organizationId, organizationId)));
    if (!vehicle) throw notFound();
    return vehicle;
  }

  private async get(organizationId: string, vehicleId: string): Promise<FleetVehicle> {
    const vehicle = (await this.list(organizationId)).find((v) => v.id === vehicleId);
    if (!vehicle) throw notFound();
    return vehicle;
  }

  /** Validated column values for the fields present in `input`. */
  private async values(
    organizationId: string,
    input: Partial<Omit<VehicleInput, 'mode'>>,
    mode: TransportMode,
  ) {
    const values: Partial<
      Pick<
        VehicleRow,
        | 'plate'
        | 'label'
        | 'seatLayoutId'
        | 'active'
        | 'brand'
        | 'model'
        | 'color'
        | 'partnerName'
        | 'year'
        | 'passengerCapacity'
        | 'lifeJackets'
        | 'amenities'
        | 'archivedAt'
      >
    > = {};
    if (input.plate !== undefined) {
      const problem = plateProblem(input.plate, mode);
      if (problem) throw new ApiException('VALIDATION_FAILED', problem, HttpStatus.BAD_REQUEST);
      values.plate = normalizePlate(input.plate);
    }
    if (input.label !== undefined) values.label = input.label?.trim() || null;
    if (input.seatLayoutId !== undefined) {
      if (input.seatLayoutId) await this.layouts.require(organizationId, input.seatLayoutId);
      values.seatLayoutId = input.seatLayoutId;
    }
    if (input.active !== undefined) values.active = input.active;
    if (input.brand !== undefined) values.brand = input.brand?.trim() || null;
    if (input.model !== undefined) values.model = input.model?.trim() || null;
    if (input.color !== undefined) values.color = input.color?.trim() || null;
    if (input.partnerName !== undefined) values.partnerName = input.partnerName?.trim() || null;
    if (input.year !== undefined) {
      if (
        input.year !== undefined &&
        input.year !== null &&
        this.importProblem({ plate: '', year: input.year })
      ) {
        throw new ApiException('VALIDATION_FAILED', 'El año no es válido.', HttpStatus.BAD_REQUEST);
      }
      values.year = input.year;
    }
    if (input.passengerCapacity !== undefined) values.passengerCapacity = input.passengerCapacity;
    if (input.lifeJackets !== undefined) values.lifeJackets = input.lifeJackets;
    if (input.amenities !== undefined) values.amenities = normalizeAmenities(input.amenities);
    if (input.archived !== undefined) {
      values.archivedAt = input.archived ? new Date() : null;
      // Archiving retires the vehicle; bringing it back leaves it inactive until someone reactivates it.
      if (input.archived) values.active = false;
    }
    return values;
  }

  private async save(write: () => Promise<VehicleRow[]>): Promise<VehicleRow> {
    try {
      const [row] = await write();
      return row!;
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw ApiException.conflict(
          'Another vehicle already has this plate',
          'VEHICLE_PLATE_TAKEN',
        );
      }
      throw error;
    }
  }

  private record(
    action: string,
    vehicle: VehicleRow,
    actor: Authenticated,
    meta: RequestMeta,
    metadata: Record<string, unknown> = {},
  ) {
    return this.audit.record({
      action,
      actorUserId: actor.user.id,
      targetType: 'vehicle',
      targetId: vehicle.id,
      ip: meta.ip,
      metadata: { organizationId: vehicle.organizationId, ...metadata },
    });
  }
}

const layoutColumns = {
  id: seatLayouts.id,
  name: seatLayouts.name,
  capacity: seatLayouts.capacity,
};

/** The independent driver who owns the vehicle (ADR-039), when there is one. */
const ownerColumns = {
  userId: users.id,
  firstName: users.firstName,
  lastName: users.lastName,
};

export interface DocumentUpload {
  buffer: Buffer;
  size: number;
}

/** Capacity and life jackets only make sense on a boat (ADR-202). */
function assertBoatOnly(input: { passengerCapacity?: number | null; lifeJackets?: number | null }) {
  if (
    (input.passengerCapacity !== undefined && input.passengerCapacity !== null) ||
    (input.lifeJackets !== undefined && input.lifeJackets !== null)
  ) {
    throw ApiException.conflict(
      'Capacity and life jackets are only recorded for boats',
      'VEHICLE_BOAT_ONLY',
    );
  }
}

/** Taxi and moto lines: an active vehicle without a valid RCV policy takes no rides (ADR-072). */
function lacksPolicy(vehicle: FleetVehicle, needsPolicy: boolean): boolean {
  if (!needsPolicy || !vehicle.active) return false;
  const policy = vehicle.documents.find((d) => d.kind === 'insurance');
  return !policy || policy.status === 'expired';
}

function toVehicle(
  row: VehicleRow,
  layout: FleetVehicle['seatLayout'],
  owner: FleetVehicle['owner'],
  docs: VehicleDocumentRow[],
  today: string,
): FleetVehicle {
  const documents = docs
    .map((d) => ({
      kind: d.kind,
      number: d.number,
      expiresOn: d.expiresOn,
      status: vehicleDocumentStatus(d.expiresOn, today),
      hasFile: d.fileKey !== null,
    }))
    .sort(
      (a, b) => VEHICLE_DOCUMENT_KINDS.indexOf(a.kind) - VEHICLE_DOCUMENT_KINDS.indexOf(b.kind),
    );
  return {
    id: row.id,
    organizationId: row.organizationId,
    plate: row.plate,
    label: row.label,
    mode: row.mode,
    seatLayout: layout,
    active: row.active,
    availability: row.availability,
    availabilitySince: row.availabilitySince?.toISOString() ?? null,
    availabilityNote: row.availabilityNote,
    owner,
    brand: row.brand,
    model: row.model,
    color: row.color,
    partnerName: row.partnerName,
    year: row.year,
    passengerCapacity: row.passengerCapacity,
    lifeJackets: row.lifeJackets,
    amenities: normalizeAmenities(row.amenities),
    archived: row.archivedAt !== null,
    documents,
    documentAlert: worstDocumentStatus(documents.map((d) => d.status)),
    createdAt: row.createdAt.toISOString(),
  };
}
