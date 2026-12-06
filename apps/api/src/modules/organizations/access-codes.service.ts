import { randomInt } from 'node:crypto';
import { HttpStatus, Injectable } from '@nestjs/common';
import {
  ACCESS_CODE_ALPHABET,
  ACCESS_CODE_LENGTH,
  ACCESS_CODE_VALID_DAYS,
  LEGAL_VERSION,
  formatAccessCode,
  normalizeAccessCode,
  type AccessCode,
  type AccessCodeStatus,
  type AuthResponse,
  type CreateAccessCodeRequest,
  type CreatedAccessCode,
} from '@vtp/shared-types';
import { and, desc, eq, gt, isNull } from 'drizzle-orm';
import { ApiException } from '../../common/errors/api.exception.js';
import { DatabaseService } from '../../database/database.service.js';
import { AuditService } from '../audit/audit.service.js';
import { TokenService } from '../identity/crypto/token.service.js';
import { users } from '../identity/identity.schema.js';
import type { Authenticated, RequestMeta } from '../identity/sessions.service.js';
import { SessionsService } from '../identity/sessions.service.js';
import { UsersService } from '../identity/users.service.js';
import type { OrganizationAccess } from './organization-access.js';
import { OrganizationsService } from './organizations.service.js';
import {
  accessCodes,
  memberships,
  organizations,
  type AccessCodeRow,
} from './organizations.schema.js';

const DAY_MS = 24 * 3_600_000;

const statusOf = (row: AccessCodeRow, now = Date.now()): AccessCodeStatus =>
  row.usedAt ? 'used' : row.revokedAt ? 'revoked' : +row.expiresAt <= now ? 'expired' : 'pending';

const view = (row: AccessCodeRow): AccessCode => ({
  id: row.id,
  firstName: row.firstName,
  lastName: row.lastName,
  userId: row.userId,
  status: statusOf(row),
  createdAt: row.createdAt.toISOString(),
  expiresAt: row.expiresAt.toISOString(),
  usedAt: row.usedAt?.toISOString() ?? null,
});

const invalidCode = () =>
  new ApiException('OTP_INVALID', 'The code is not valid or has expired', HttpStatus.UNAUTHORIZED);

/** A random code from the alphabet without look-alikes (never `Math.random`). */
function newCode(): string {
  let code = '';
  for (let i = 0; i < ACCESS_CODE_LENGTH; i++) {
    code += ACCESS_CODE_ALPHABET[randomInt(ACCESS_CODE_ALPHABET.length)];
  }
  return code;
}

/**
 * Access codes (ADR-061): a driver without e-mail joins a company with a one-use code its owner
 * or administrator creates, and the session stays on the phone. A lost phone gets a new code for
 * the same account, which closes the old sessions.
 */
@Injectable()
export class AccessCodesService {
  constructor(
    private readonly database: DatabaseService,
    private readonly audit: AuditService,
    private readonly sessions: SessionsService,
    private readonly tokens: TokenService,
    private readonly users: UsersService,
    private readonly organizations: OrganizationsService,
  ) {}

  /** Only an HMAC of the code is stored, and a code of this use cannot be mistaken for a token. */
  private hash(code: string): string {
    return this.tokens.hash(`access-code:${code}`);
  }

  async list(organizationId: string): Promise<AccessCode[]> {
    const rows = await this.database.db
      .select()
      .from(accessCodes)
      .where(eq(accessCodes.organizationId, organizationId))
      .orderBy(desc(accessCodes.createdAt))
      .limit(100);
    return rows.map(view);
  }

  async create(
    access: OrganizationAccess,
    input: CreateAccessCodeRequest,
    actor: Authenticated,
    meta: RequestMeta,
  ): Promise<CreatedAccessCode> {
    const { organization } = access;
    this.organizations.assertRoleAllowed(organization, 'driver');
    this.organizations.assertCanManage(access, 'driver');
    let firstName = input.firstName.trim();
    let lastName = input.lastName.trim();
    if (input.userId) {
      // A new code for a driver who already joined with one (lost phone).
      const [member] = await this.database.db
        .select({
          role: memberships.role,
          codeOnly: users.codeOnly,
          firstName: users.firstName,
          lastName: users.lastName,
        })
        .from(memberships)
        .innerJoin(users, eq(users.id, memberships.userId))
        .where(
          and(
            eq(memberships.organizationId, organization.id),
            eq(memberships.userId, input.userId),
          ),
        );
      if (!member) throw new ApiException('NOT_FOUND', 'Member not found', HttpStatus.NOT_FOUND);
      if (member.role !== 'driver' || !member.codeOnly) {
        throw ApiException.conflict(
          'Only a driver who joined with an access code gets a new one',
          'ACCESS_CODE_NOT_FOR_DRIVER',
        );
      }
      firstName = member.firstName ?? firstName;
      lastName = member.lastName ?? lastName;
    }
    const code = newCode();
    const [row] = await this.database.db
      .insert(accessCodes)
      .values({
        organizationId: organization.id,
        userId: input.userId ?? null,
        firstName,
        lastName,
        codeHash: this.hash(code),
        createdByUserId: actor.user.id,
        expiresAt: new Date(Date.now() + ACCESS_CODE_VALID_DAYS * DAY_MS),
      })
      .returning();
    await this.audit.record({
      action: 'access_code.created',
      actorUserId: actor.user.id,
      targetType: 'organization',
      targetId: organization.id,
      ip: meta.ip,
      metadata: { codeId: row!.id, reissue: Boolean(input.userId) },
    });
    return { ...view(row!), code: formatAccessCode(code) };
  }

  async revoke(
    access: OrganizationAccess,
    codeId: string,
    actor: Authenticated,
    meta: RequestMeta,
  ): Promise<void> {
    const [row] = await this.database.db
      .update(accessCodes)
      .set({ revokedAt: new Date() })
      .where(
        and(
          eq(accessCodes.id, codeId),
          eq(accessCodes.organizationId, access.organization.id),
          isNull(accessCodes.usedAt),
          isNull(accessCodes.revokedAt),
        ),
      )
      .returning({ id: accessCodes.id });
    if (!row) throw new ApiException('NOT_FOUND', 'Code not found', HttpStatus.NOT_FOUND);
    await this.audit.record({
      action: 'access_code.revoked',
      actorUserId: actor.user.id,
      targetType: 'organization',
      targetId: access.organization.id,
      ip: meta.ip,
      metadata: { codeId },
    });
  }

  /**
   * The driver's first sign-in on a phone. The code is claimed in one statement (so two phones
   * cannot use it), then the account is created (or, for a new code of a driver who already
   * joined, found again and its old sessions closed) and a session starts.
   */
  async use(typed: string, meta: RequestMeta): Promise<AuthResponse> {
    const code = normalizeAccessCode(typed);
    if (!code) throw invalidCode();
    const [claimed] = await this.database.db
      .update(accessCodes)
      .set({ usedAt: new Date() })
      .where(
        and(
          eq(accessCodes.codeHash, this.hash(code)),
          isNull(accessCodes.usedAt),
          isNull(accessCodes.revokedAt),
          gt(accessCodes.expiresAt, new Date()),
        ),
      )
      .returning();
    if (!claimed) throw invalidCode();
    const [organization] = await this.database.db
      .select({ id: organizations.id, status: organizations.status })
      .from(organizations)
      .where(eq(organizations.id, claimed.organizationId));
    if (
      !organization ||
      organization.status === 'suspended' ||
      organization.status === 'rejected'
    ) {
      throw invalidCode();
    }

    let userId = claimed.userId;
    if (userId) {
      const [still] = await this.database.db
        .select({ role: memberships.role, status: users.status })
        .from(memberships)
        .innerJoin(users, eq(users.id, memberships.userId))
        .where(
          and(
            eq(memberships.organizationId, claimed.organizationId),
            eq(memberships.userId, userId),
          ),
        );
      if (!still || still.role !== 'driver' || still.status !== 'active') throw invalidCode();
      // The old phone is no longer the driver's: its sessions end.
      await this.sessions.revokeAll(userId, 'access_code_reissued');
    } else {
      userId = await this.database.db.transaction(async (tx) => {
        const [created] = await tx
          .insert(users)
          .values({
            firstName: claimed.firstName,
            lastName: claimed.lastName,
            codeOnly: true,
            termsVersion: LEGAL_VERSION,
            termsAcceptedAt: new Date(),
          })
          .returning({ id: users.id });
        await this.organizations.addMember(tx, claimed.organizationId, created!.id, 'driver');
        await tx
          .update(accessCodes)
          .set({ userId: created!.id })
          .where(eq(accessCodes.id, claimed.id));
        return created!.id;
      });
    }
    const user = await this.users.findById(userId);
    await this.audit.record({
      action: 'access_code.used',
      actorUserId: userId,
      targetType: 'organization',
      targetId: claimed.organizationId,
      ip: meta.ip,
      metadata: { codeId: claimed.id, reissue: Boolean(claimed.userId) },
    });
    return {
      user: this.users.toProfile(user!),
      tokens: await this.sessions.create(userId, 'transport', meta),
    };
  }
}
