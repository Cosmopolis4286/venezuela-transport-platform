import { createHash, randomBytes } from 'node:crypto';
import { HttpStatus, Injectable } from '@nestjs/common';
import {
  STAFF_CREDENTIAL_DAYS,
  STAFF_QR_PREFIX,
  staffTokenFromQr,
  type IssuedStaffCredential,
  type OrganizationRole,
  type StaffCredential,
  type StaffCredentialVerification,
} from '@vtp/shared-types';
import { and, desc, eq } from 'drizzle-orm';
import { ApiException } from '../../common/errors/api.exception.js';
import { DatabaseService } from '../../database/database.service.js';
import { AuditService } from '../audit/audit.service.js';
import { users } from '../identity/identity.schema.js';
import type { RequestMeta } from '../identity/sessions.service.js';
import { applications, driverPhotos } from '../onboarding/onboarding.schema.js';
import type { OrganizationAccess } from '../organizations/organization-access.js';
import { memberships, organizations } from '../organizations/organizations.schema.js';
import { staffCredentials } from './credentials.schema.js';

const DAY_MS = 24 * 3600_000;
const hash = (token: string) => createHash('sha256').update(token).digest('hex');
const notFound = () =>
  new ApiException('NOT_FOUND', 'Credential not found for this organization', HttpStatus.NOT_FOUND);

const orgName = (o: { tradeName: string | null; legalName: string }) => o.tradeName ?? o.legalName;

/**
 * Whether a reader of `access`'s organization may read a code of `ownerOrganizationId` (ADR-090):
 * always their own organization's; and an active terminal organization may read any
 * organization's, because a terminal accredits the staff and vehicles of every line that
 * operates there. Everyone else gets "not found", as if the code did not exist.
 */
export function mayRead(access: OrganizationAccess, ownerOrganizationId: string): boolean {
  return (
    access.organization.id === ownerOrganizationId ||
    (access.organization.type === 'terminal' && access.organization.status === 'active')
  );
}

type CredentialRow = typeof staffCredentials.$inferSelect;

/**
 * Staff QR credentials (ADR-087). They prove identity and current standing, never permission:
 * what a person may do still comes from their membership role. The server re-checks the
 * membership, the organization and the identity check (KYC, for drivers) on every scan.
 */
@Injectable()
export class CredentialsService {
  constructor(
    private readonly database: DatabaseService,
    private readonly audit: AuditService,
  ) {}

  private toCredential(
    row: CredentialRow,
    organizationName: string,
    role: OrganizationRole,
  ): StaffCredential {
    return {
      id: row.id,
      organizationId: row.organizationId,
      organizationName,
      role,
      status: row.status,
      issuedAt: row.createdAt.toISOString(),
      expiresAt: row.expiresAt.toISOString(),
      revokedAt: row.revokedAt?.toISOString() ?? null,
    };
  }

  /** Whether the identity check behind the role still stands (drivers need an approved KYC). */
  private async identityOk(userId: string, role: OrganizationRole): Promise<boolean> {
    if (role !== 'driver') return true;
    const [approved] = await this.database.db
      .select({ id: applications.id })
      .from(applications)
      .where(and(eq(applications.userId, userId), eq(applications.status, 'approved')))
      .limit(1);
    return Boolean(approved);
  }

  /** The caller's credentials, newest first (never the token). */
  async mine(userId: string): Promise<StaffCredential[]> {
    const rows = await this.database.db
      .select({
        credential: staffCredentials,
        organization: organizations,
        role: memberships.role,
      })
      .from(staffCredentials)
      .innerJoin(organizations, eq(organizations.id, staffCredentials.organizationId))
      .innerJoin(
        memberships,
        and(
          eq(memberships.userId, staffCredentials.userId),
          eq(memberships.organizationId, staffCredentials.organizationId),
        ),
      )
      .where(eq(staffCredentials.userId, userId))
      .orderBy(desc(staffCredentials.createdAt))
      .limit(50);
    return rows.map((r) => this.toCredential(r.credential, orgName(r.organization), r.role));
  }

  /** Issues (or renews) the caller's credential for an organization they belong to. */
  async issue(
    userId: string,
    organizationId: string,
    meta: RequestMeta,
  ): Promise<IssuedStaffCredential> {
    const [member] = await this.database.db
      .select({
        role: memberships.role,
        organization: organizations,
      })
      .from(memberships)
      .innerJoin(organizations, eq(organizations.id, memberships.organizationId))
      .where(and(eq(memberships.userId, userId), eq(memberships.organizationId, organizationId)));
    if (!member) throw notFound();
    if (member.organization.status !== 'active') {
      throw ApiException.conflict('The organization is not active', 'ORGANIZATION_NOT_ACTIVE');
    }
    if (!(await this.identityOk(userId, member.role))) {
      throw ApiException.conflict(
        'Your identity check is not approved',
        'IDENTITY_NOT_APPROVED_FOR_CREDENTIAL',
      );
    }
    const token = randomBytes(24).toString('base64url');
    const now = new Date();
    const row = await this.database.db.transaction(async (tx) => {
      await tx
        .update(staffCredentials)
        .set({
          status: 'revoked',
          revokedAt: now,
          revokedByUserId: userId,
          revokedReason: 'renewed',
        })
        .where(
          and(
            eq(staffCredentials.userId, userId),
            eq(staffCredentials.organizationId, organizationId),
            eq(staffCredentials.status, 'active'),
          ),
        );
      const [created] = await tx
        .insert(staffCredentials)
        .values({
          userId,
          organizationId,
          tokenHash: hash(token),
          expiresAt: new Date(now.getTime() + STAFF_CREDENTIAL_DAYS * DAY_MS),
        })
        .returning();
      return created!;
    });
    await this.audit.record({
      action: 'staff_credential.issued',
      actorUserId: userId,
      targetType: 'staff_credential',
      targetId: row.id,
      ip: meta.ip,
      metadata: { organizationId },
    });
    return {
      credential: this.toCredential(row, orgName(member.organization), member.role),
      qr: `${STAFF_QR_PREFIX}${token}`,
    };
  }

  /** The owner revokes theirs (lost phone), or a manager revokes a member's. */
  async revoke(
    credentialId: string,
    by: { userId: string; organizationId?: string; own: boolean },
    reason: string | undefined,
    meta: RequestMeta,
  ): Promise<void> {
    const [row] = await this.database.db
      .select()
      .from(staffCredentials)
      .where(eq(staffCredentials.id, credentialId));
    if (!row || (by.own ? row.userId !== by.userId : row.organizationId !== by.organizationId)) {
      throw notFound();
    }
    if (row.status === 'revoked') return;
    await this.database.db
      .update(staffCredentials)
      .set({
        status: 'revoked',
        revokedAt: new Date(),
        revokedByUserId: by.userId,
        revokedReason: reason?.trim() || (by.own ? 'by owner' : 'by organization'),
      })
      .where(eq(staffCredentials.id, credentialId));
    await this.audit.record({
      action: 'staff_credential.revoked',
      actorUserId: by.userId,
      targetType: 'staff_credential',
      targetId: credentialId,
      ip: meta.ip,
      metadata: { organizationId: row.organizationId, own: by.own },
    });
  }

  /** The organization's credentials, for its managers. */
  async ofOrganization(
    organizationId: string,
  ): Promise<(StaffCredential & { fullName: string })[]> {
    const rows = await this.database.db
      .select({
        credential: staffCredentials,
        organization: organizations,
        role: memberships.role,
        firstName: users.firstName,
        lastName: users.lastName,
      })
      .from(staffCredentials)
      .innerJoin(organizations, eq(organizations.id, staffCredentials.organizationId))
      .innerJoin(users, eq(users.id, staffCredentials.userId))
      .innerJoin(
        memberships,
        and(
          eq(memberships.userId, staffCredentials.userId),
          eq(memberships.organizationId, staffCredentials.organizationId),
        ),
      )
      .where(eq(staffCredentials.organizationId, organizationId))
      .orderBy(desc(staffCredentials.createdAt))
      .limit(200);
    return rows.map((r) => ({
      ...this.toCredential(r.credential, orgName(r.organization), r.role),
      fullName: `${r.firstName ?? ''} ${r.lastName ?? ''}`.trim(),
    }));
  }

  /**
   * Checks a scanned code for the reader's organization. A code that is not ours, or belongs to
   * another organization, is 404; every other outcome is a `result` the reader can show. Each
   * scan is audited with who scanned, which credential and the result.
   */
  async verify(
    access: OrganizationAccess,
    qr: string,
    readerUserId: string,
    meta: RequestMeta,
    now = Date.now(),
  ): Promise<StaffCredentialVerification> {
    const token = staffTokenFromQr(qr);
    if (!token) throw notFound();
    const [row] = await this.database.db
      .select({
        credential: staffCredentials,
        organization: organizations,
        firstName: users.firstName,
        lastName: users.lastName,
        userStatus: users.status,
      })
      .from(staffCredentials)
      .innerJoin(organizations, eq(organizations.id, staffCredentials.organizationId))
      .innerJoin(users, eq(users.id, staffCredentials.userId))
      .where(eq(staffCredentials.tokenHash, hash(token)));
    if (!row || !mayRead(access, row.organization.id)) throw notFound();
    const { credential } = row;
    const crossOrganization = row.organization.id !== access.organization.id;
    const [member] = await this.database.db
      .select({ role: memberships.role })
      .from(memberships)
      .where(
        and(
          eq(memberships.userId, credential.userId),
          eq(memberships.organizationId, credential.organizationId),
        ),
      );

    let result: StaffCredentialVerification['result'];
    if (credential.status === 'revoked') result = 'revoked';
    else if (credential.expiresAt.getTime() <= now) result = 'expired';
    else if (
      !member ||
      row.organization.status !== 'active' ||
      row.userStatus !== 'active' ||
      !(await this.identityOk(credential.userId, member.role))
    ) {
      result = 'inactive';
    } else result = 'valid';

    const [photo] = await this.database.db
      .select({ id: driverPhotos.id })
      .from(driverPhotos)
      .where(and(eq(driverPhotos.userId, credential.userId), eq(driverPhotos.status, 'approved')))
      .limit(1);
    await this.audit.record({
      action: 'staff_credential.verified',
      actorUserId: readerUserId,
      targetType: 'staff_credential',
      targetId: credential.id,
      ip: meta.ip,
      metadata: {
        organizationId: access.organization.id,
        ownerOrganizationId: row.organization.id,
        crossOrganization,
        result,
      },
    });
    return {
      result,
      fullName: `${row.firstName ?? ''} ${row.lastName ?? ''}`.trim(),
      role: member?.role ?? 'driver',
      organizationName: orgName(row.organization),
      crossOrganization,
      hasApprovedPhoto: Boolean(photo),
      issuedAt: credential.createdAt.toISOString(),
      expiresAt: credential.expiresAt.toISOString(),
    };
  }
}
