import {
  HttpStatus,
  Injectable,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from '@nestjs/common';
import {
  ADMIN_ONLY_PERMISSIONS,
  PLATFORM_PERMISSIONS,
  PLATFORM_ROLES,
  PLATFORM_ROLE_PERMISSIONS,
  effectivePlatformPermissions,
  setPlatformPermissionOverrides,
  type PlatformPermission,
  type PlatformRole,
  type PlatformRoleSetting,
} from '@vtp/shared-types';
import { eq } from 'drizzle-orm';
import { ApiException } from '../../common/errors/api.exception.js';
import { DatabaseService } from '../../database/database.service.js';
import { AuditService } from '../audit/audit.service.js';
import type { Authenticated, RequestMeta } from '../identity/sessions.service.js';
import { platformRolePermissions } from './platform-roles.schema.js';

/** Other API instances pick up an edit within this time. */
const REFRESH_MS = 15_000;

/**
 * What each platform role may do (ADR-154): the defaults in shared-types plus the edits admins
 * save here. The edits are loaded into the shared-types helper that every guard asks, so a change
 * applies at once on this instance and within seconds on the others. Admins keep everything and
 * `staff.manage` stays theirs, so the staff can never be locked out.
 */
@Injectable()
export class PlatformRolesService implements OnApplicationBootstrap, OnApplicationShutdown {
  private timer?: NodeJS.Timeout;

  constructor(
    private readonly database: DatabaseService,
    private readonly audit: AuditService,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    await this.reload().catch(() => undefined);
    if (process.env.NODE_ENV === 'test') return;
    this.timer = setInterval(() => void this.reload().catch(() => undefined), REFRESH_MS);
    this.timer.unref();
  }

  onApplicationShutdown(): void {
    clearInterval(this.timer);
  }

  async reload(): Promise<void> {
    const rows = await this.database.db.select().from(platformRolePermissions);
    setPlatformPermissionOverrides(
      rows.flatMap((r) =>
        PLATFORM_PERMISSIONS.includes(r.permission as PlatformPermission)
          ? [{ role: r.role, permission: r.permission as PlatformPermission, granted: r.granted }]
          : [],
      ),
    );
  }

  list(): PlatformRoleSetting[] {
    return PLATFORM_ROLES.map((role) => ({
      role,
      permissions: effectivePlatformPermissions(role),
      defaults: [...PLATFORM_ROLE_PERMISSIONS[role]],
      locked: role === 'admin',
    }));
  }

  /** Saves the full list of permissions a role should have, as differences from its defaults. */
  async set(
    staff: Authenticated,
    role: PlatformRole,
    wanted: PlatformPermission[],
    meta: RequestMeta,
  ): Promise<PlatformRoleSetting[]> {
    if (!PLATFORM_ROLES.includes(role)) {
      throw new ApiException('NOT_FOUND', 'Unknown role', HttpStatus.NOT_FOUND);
    }
    if (role === 'admin') {
      throw ApiException.conflict('The admin role cannot be edited', 'PLATFORM_ROLE_LOCKED');
    }
    const unique = new Set(wanted);
    for (const permission of unique) {
      if (
        !PLATFORM_PERMISSIONS.includes(permission) ||
        ADMIN_ONLY_PERMISSIONS.includes(permission)
      ) {
        throw new ApiException('VALIDATION_FAILED', 'Unknown permission', HttpStatus.BAD_REQUEST);
      }
    }
    const defaults = new Set<PlatformPermission>(PLATFORM_ROLE_PERMISSIONS[role]);
    const rows = PLATFORM_PERMISSIONS.filter(
      (p) => !ADMIN_ONLY_PERMISSIONS.includes(p) && unique.has(p) !== defaults.has(p),
    ).map((permission) => ({
      role,
      permission,
      granted: unique.has(permission),
      updatedBy: staff.user.id,
    }));
    const before = effectivePlatformPermissions(role);
    await this.database.db.transaction(async (tx) => {
      await tx.delete(platformRolePermissions).where(eq(platformRolePermissions.role, role));
      if (rows.length) await tx.insert(platformRolePermissions).values(rows);
    });
    await this.reload();
    const after = effectivePlatformPermissions(role);
    await this.audit.record({
      action: 'platform_role.permissions_changed',
      actorUserId: staff.user.id,
      targetType: 'platform_role',
      targetId: role,
      ip: meta.ip,
      metadata: {
        added: after.filter((p) => !before.includes(p)),
        removed: before.filter((p) => !after.includes(p)),
      },
    });
    return this.list();
  }
}
