import { HttpStatus, Injectable } from '@nestjs/common';
import {
  MAX_FIELD_DEVICES_PER_USER,
  type FieldDevice,
  type FieldDeviceStatus,
} from '@vtp/shared-types';
import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { ApiException } from '../../common/errors/api.exception.js';
import { DatabaseService } from '../../database/database.service.js';
import { AuditService } from '../audit/audit.service.js';
import { users } from '../identity/identity.schema.js';
import type { Authenticated, RequestMeta } from '../identity/sessions.service.js';
import type { OrganizationAccess } from '../organizations/organization-access.js';
import { memberships } from '../organizations/organizations.schema.js';
import { fieldDevices } from './field-devices.schema.js';

/** What a boarding from this device becomes: `unknown` is a device nobody approved. */
export type DeviceTrust = FieldDeviceStatus | 'unknown';

const DEVICE_ID = /^[A-Za-z0-9_-]{16,64}$/;

/**
 * Phones that scan tickets (ADR-193): the first one of an account is trusted, the next ones wait
 * for the line, and a revoked one is refused. Registering never blocks the scan by itself.
 */
@Injectable()
export class FieldDevicesService {
  constructor(
    private readonly database: DatabaseService,
    private readonly audit: AuditService,
  ) {}

  /**
   * Registers the phone on its first sync and returns how far to trust it. No id (an old app),
   * a malformed one, or a phone beyond the account's limit are `unknown`: not registered.
   */
  async touch(userId: string, deviceId?: string, label?: string): Promise<DeviceTrust> {
    if (!deviceId || !DEVICE_ID.test(deviceId)) return 'unknown';
    const name = label?.trim().slice(0, 80) || null;
    return await this.database.db.transaction(async (tx) => {
      // Two phones of one account registering at once must not both become the first.
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${'field-device:' + userId}))`);
      const own = await tx.select().from(fieldDevices).where(eq(fieldDevices.userId, userId));
      const known = own.find((d) => d.deviceId === deviceId);
      if (known) {
        await tx
          .update(fieldDevices)
          .set({ lastSeenAt: new Date(), ...(name ? { label: name } : {}) })
          .where(eq(fieldDevices.id, known.id));
        return known.status;
      }
      if (own.length >= MAX_FIELD_DEVICES_PER_USER) return 'unknown';
      const status: FieldDeviceStatus = own.length === 0 ? 'trusted' : 'pending';
      await tx.insert(fieldDevices).values({ userId, deviceId, label: name, status });
      return status;
    });
  }

  /** Phones of the people who work in the organization, those waiting first. */
  async list(access: OrganizationAccess): Promise<FieldDevice[]> {
    const rows = await this.database.db
      .select({
        device: fieldDevices,
        user: { id: users.id, firstName: users.firstName, lastName: users.lastName },
      })
      .from(fieldDevices)
      .innerJoin(users, eq(users.id, fieldDevices.userId))
      .innerJoin(
        memberships,
        and(
          eq(memberships.userId, fieldDevices.userId),
          eq(memberships.organizationId, access.organization.id),
        ),
      )
      .orderBy(sql`(${fieldDevices.status} = 'pending') desc`, desc(fieldDevices.lastSeenAt))
      .limit(500);
    return rows.map(({ device, user }) => ({
      id: device.id,
      user: {
        id: user.id,
        name: [user.firstName, user.lastName].filter(Boolean).join(' ') || null,
      },
      label: device.label,
      status: device.status,
      firstSeenAt: device.createdAt.toISOString(),
      lastSeenAt: device.lastSeenAt.toISOString(),
      decidedAt: device.decidedAt?.toISOString() ?? null,
    }));
  }

  /** The line approves a waiting phone, or revokes one (also an approved one). */
  async decide(
    access: OrganizationAccess,
    id: string,
    decision: 'approve' | 'revoke',
    auth: Authenticated,
    meta: RequestMeta,
  ): Promise<FieldDevice> {
    const next: FieldDeviceStatus = decision === 'approve' ? 'trusted' : 'revoked';
    const from: FieldDeviceStatus[] =
      decision === 'approve' ? ['pending', 'revoked'] : ['pending', 'trusted'];
    const members = this.database.db
      .select({ userId: memberships.userId })
      .from(memberships)
      .where(eq(memberships.organizationId, access.organization.id));
    const [row] = await this.database.db
      .update(fieldDevices)
      .set({ status: next, decidedByUserId: auth.user.id, decidedAt: new Date() })
      .where(
        and(
          eq(fieldDevices.id, id),
          inArray(fieldDevices.status, from),
          inArray(fieldDevices.userId, members),
        ),
      )
      .returning({ id: fieldDevices.id, userId: fieldDevices.userId });
    if (!row) {
      const [existing] = await this.database.db
        .select({ id: fieldDevices.id, userId: fieldDevices.userId })
        .from(fieldDevices)
        .innerJoin(
          memberships,
          and(
            eq(memberships.userId, fieldDevices.userId),
            eq(memberships.organizationId, access.organization.id),
          ),
        )
        .where(eq(fieldDevices.id, id));
      if (!existing) {
        throw new ApiException('NOT_FOUND', 'Device not found', HttpStatus.NOT_FOUND);
      }
      throw ApiException.conflict(
        'This device already has that status',
        'FIELD_DEVICE_ALREADY_DECIDED',
      );
    }
    await this.audit.record({
      action: decision === 'approve' ? 'field_device.approved' : 'field_device.revoked',
      actorUserId: auth.user.id,
      targetType: 'field_device',
      targetId: row.id,
      ip: meta.ip,
      metadata: { organizationId: access.organization.id, userId: row.userId },
    });
    return (await this.list(access)).find((d) => d.id === id)!;
  }
}
