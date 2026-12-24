import { HttpStatus, Injectable } from '@nestjs/common';
import { assertNotGuest } from '../identity/guest.service.js';
import {
  ROLE_PERMISSIONS,
  roleAllowedFor,
  type CreateIndependentLineRequest,
  type CreateOrganizationRequest,
  type IndependentLine,
  type Organization,
  type OrganizationMember,
  type OrganizationMembershipSummary,
  type OrganizationOverview,
  type OrganizationRole,
  type OrganizationStatus,
  type ReviewOrganizationRequest,
  type UpdateOrganizationRequest,
} from '@vtp/shared-types';
import { and, asc, count, desc, eq, sql } from 'drizzle-orm';
import { ApiException } from '../../common/errors/api.exception.js';
import { DatabaseService, type Transaction } from '../../database/database.service.js';
import { OrganizationDocumentsService } from './organization-documents.service.js';
import { AuditService } from '../audit/audit.service.js';
import { normalizeEmail, normalizePhone } from '../identity/contact.js';
import type { Authenticated, RequestMeta } from '../identity/sessions.service.js';
import { UsersService } from '../identity/users.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import type { OrganizationAccess } from './organization-access.js';
import { memberships, organizations, type OrganizationRow } from './organizations.schema.js';
import { normalizeRif } from './rif.js';

/** Caps how many unreviewed organizations one person can register (keeps the review queue usable). */
const MAX_PENDING_PER_USER = 5;

/** Allowed review transitions: decision → statuses it may be applied to. */
const REVIEW_TRANSITIONS: Record<
  ReviewOrganizationRequest['decision'],
  { from: OrganizationStatus[]; to: OrganizationStatus }
> = {
  approve: { from: ['pending_review', 'suspended', 'rejected'], to: 'active' },
  reject: { from: ['pending_review'], to: 'rejected' },
  suspend: { from: ['active'], to: 'suspended' },
};

@Injectable()
export class OrganizationsService {
  constructor(
    private readonly database: DatabaseService,
    private readonly users: UsersService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
    private readonly documents: OrganizationDocumentsService,
  ) {}

  /** Anyone signed in may register an organization; it stays `pending_review` until approved. */
  async create(
    auth: Authenticated,
    input: CreateOrganizationRequest,
    meta: RequestMeta,
  ): Promise<OrganizationMembershipSummary> {
    assertNotGuest(auth);
    const values = {
      type: input.type,
      rif: this.requireRif(input.rif),
      createdBy: auth.user.id,
      ...this.contactFields(input),
      legalName: input.legalName.trim(),
    };
    const [pending] = await this.database.db
      .select({ total: count() })
      .from(organizations)
      .where(
        and(eq(organizations.createdBy, auth.user.id), eq(organizations.status, 'pending_review')),
      );
    if ((pending?.total ?? 0) >= MAX_PENDING_PER_USER) {
      throw new ApiException(
        'RATE_LIMITED',
        'You have too many organizations awaiting review',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    const organization = await this.database.db.transaction(async (tx) => {
      const [created] = await tx
        .insert(organizations)
        .values(values)
        .onConflictDoNothing({ target: organizations.rif })
        .returning();
      if (!created) {
        throw ApiException.conflict(
          'An organization with this RIF is already registered',
          'RIF_TAKEN',
        );
      }
      await tx
        .insert(memberships)
        .values({ organizationId: created.id, userId: auth.user.id, role: 'owner' });
      return created;
    });
    await this.audit.record({
      action: 'organization.created',
      actorUserId: auth.user.id,
      targetType: 'organization',
      targetId: organization.id,
      ip: meta.ip,
      metadata: { type: organization.type },
    });
    return this.summary(organization, 'owner');
  }

  /**
   * A line the platform runs for independent drivers (ADR-039). Platform admins only (the
   * controller checks it): active at once, and the admin who creates it becomes its owner, so the
   * platform's staff manage it from the portal like any other line.
   */
  async createIndependentLine(
    auth: Authenticated,
    input: CreateIndependentLineRequest,
    meta: RequestMeta,
  ): Promise<OrganizationMembershipSummary> {
    assertNotGuest(auth);
    // One line per vehicle type: independent drivers join it without choosing (ADR-039).
    const [existing] = await this.database.db
      .select({ id: organizations.id })
      .from(organizations)
      .where(and(eq(organizations.operatedByPlatform, true), eq(organizations.type, input.type)))
      .limit(1);
    if (existing) {
      throw ApiException.conflict(
        'The platform already has a line for independent drivers of this vehicle',
        'INDEPENDENT_LINE_EXISTS',
      );
    }
    const organization = await this.database.db.transaction(async (tx) => {
      const [created] = await tx
        .insert(organizations)
        .values({
          type: input.type,
          legalName: input.legalName.trim(),
          tradeName: input.tradeName?.trim() || null,
          rif: this.requireRif(input.rif),
          status: 'active',
          operatedByPlatform: true,
          createdBy: auth.user.id,
          reviewedBy: auth.user.id,
          reviewedAt: new Date(),
        })
        .onConflictDoNothing()
        .returning();
      if (!created) {
        // The RIF is taken, or another admin just created the line (organizations_platform_line_key).
        throw ApiException.conflict(
          'The RIF is taken or the platform already has a line for these drivers',
          'INDEPENDENT_LINE_EXISTS',
        );
      }
      await tx
        .insert(memberships)
        .values({ organizationId: created.id, userId: auth.user.id, role: 'owner' });
      return created;
    });
    await this.audit.record({
      action: 'organization.independent_line_created',
      actorUserId: auth.user.id,
      targetType: 'organization',
      targetId: organization.id,
      ip: meta.ip,
      metadata: { type: organization.type },
    });
    return this.summary(organization, 'owner');
  }

  /** The platform's lines for independent drivers, with how many drivers, vehicles and pending KYC. */
  async independentLines(): Promise<IndependentLine[]> {
    const rows = await this.database.db
      // The subqueries name `organizations.id` in full: in a one-table select Drizzle prints a bare
      // `"id"`, which inside them would mean the subquery's own table.
      .select({
        organization: organizations,
        drivers: sql<number>`(select count(*)::int from organization_memberships m
          where m.organization_id = organizations.id and m.role = 'driver')`,
        vehicles: sql<number>`(select count(*)::int from vehicles v
          where v.organization_id = organizations.id and v.active)`,
        pendingApplications: sql<number>`(select count(*)::int from provider_applications a
          where a.organization_id = organizations.id
            and a.status in ('submitted', 'changes_requested'))`,
      })
      .from(organizations)
      .where(eq(organizations.operatedByPlatform, true))
      .orderBy(asc(organizations.legalName));
    return rows.map((r) => ({
      organization: this.toDto(r.organization),
      drivers: r.drivers,
      vehicles: r.vehicles,
      pendingApplications: r.pendingApplications,
    }));
  }

  /** Counts for the panel's home: first steps, sidebar badges and alerts (ADR-250). */
  async overview(organizationId: string): Promise<OrganizationOverview> {
    const result = await this.database.db.execute<{
      routes: number;
      active_routes: number;
      schedules: number;
      vehicles: number;
      stopped: number;
      layouts: number;
      members: number;
      drivers: number;
      invitations: number;
    }>(sql`select
        (select count(*)::int from routes where organization_id = ${organizationId}) as routes,
        (select count(*)::int from routes where organization_id = ${organizationId}
          and status = 'active') as active_routes,
        (select count(*)::int from route_schedules s join routes r on r.id = s.route_id
          where r.organization_id = ${organizationId} and s.active) as schedules,
        (select count(*)::int from vehicles where organization_id = ${organizationId}
          and active) as vehicles,
        (select count(*)::int from vehicles where organization_id = ${organizationId}
          and active and availability <> 'available') as stopped,
        (select count(*)::int from seat_layouts where organization_id = ${organizationId}) as layouts,
        (select count(*)::int from organization_memberships
          where organization_id = ${organizationId}) as members,
        (select count(*)::int from organization_memberships
          where organization_id = ${organizationId} and role = 'driver') as drivers,
        (select count(*)::int from organization_invitations where organization_id = ${organizationId}
          and status = 'pending' and expires_at > now()) as invitations`);
    const row = result.rows[0];
    const documents = await this.documents.list(organizationId);
    return {
      routes: {
        total: row?.routes ?? 0,
        active: row?.active_routes ?? 0,
        schedules: row?.schedules ?? 0,
      },
      vehicles: { active: row?.vehicles ?? 0, stopped: row?.stopped ?? 0 },
      seatLayouts: row?.layouts ?? 0,
      members: row?.members ?? 0,
      drivers: row?.drivers ?? 0,
      pendingInvitations: row?.invitations ?? 0,
      documentsMissing: documents.complete ? 0 : Math.max(1, documents.missing.length),
    };
  }

  async findById(id: string): Promise<OrganizationRow | undefined> {
    const [row] = await this.database.db
      .select()
      .from(organizations)
      .where(eq(organizations.id, id))
      .limit(1);
    return row;
  }

  /** Adds a member (used when an organization accepts an approved applicant). 409 if already a member. */
  async addMember(
    tx: Transaction,
    organizationId: string,
    userId: string,
    role: OrganizationRole,
  ): Promise<void> {
    const [added] = await tx
      .insert(memberships)
      .values({ organizationId, userId, role })
      .onConflictDoNothing()
      .returning({ userId: memberships.userId });
    if (!added) throw ApiException.conflict('This person is already a member', 'ALREADY_MEMBER');
  }

  async listForUser(userId: string): Promise<OrganizationMembershipSummary[]> {
    const rows = await this.database.db
      .select({ organization: organizations, role: memberships.role })
      .from(memberships)
      .innerJoin(organizations, eq(organizations.id, memberships.organizationId))
      .where(eq(memberships.userId, userId))
      .orderBy(asc(organizations.legalName));
    return rows.map((row) => this.summary(row.organization, row.role));
  }

  async update(
    access: OrganizationAccess,
    input: UpdateOrganizationRequest,
    actor: Authenticated,
    meta: RequestMeta,
  ): Promise<Organization> {
    const changes = this.contactFields(input);
    if (input.legalName !== undefined)
      Object.assign(changes, { legalName: input.legalName.trim() });
    const [updated] = await this.database.db
      .update(organizations)
      .set(changes)
      .where(eq(organizations.id, access.organization.id))
      .returning();
    await this.audit.record({
      action: 'organization.updated',
      actorUserId: actor.user.id,
      targetType: 'organization',
      targetId: access.organization.id,
      ip: meta.ip,
      metadata: { fields: Object.keys(changes) },
    });
    return this.toDto(updated!);
  }

  async listMembers(organizationId: string): Promise<OrganizationMember[]> {
    const rows = await this.database.db
      .select()
      .from(memberships)
      .where(eq(memberships.organizationId, organizationId))
      .orderBy(asc(memberships.createdAt));
    const people = new Map(
      (await this.users.findManyByIds(rows.map((r) => r.userId))).map((u) => [u.id, u]),
    );
    return rows.map((row) => {
      const user = people.get(row.userId);
      return {
        userId: row.userId,
        firstName: user?.firstName ?? null,
        lastName: user?.lastName ?? null,
        email: user?.email ?? null,
        phone: user?.phone ?? null,
        role: row.role,
        joinedAt: row.createdAt.toISOString(),
        codeOnly: user?.codeOnly ?? false,
      };
    });
  }

  async changeMemberRole(
    access: OrganizationAccess,
    targetUserId: string,
    role: OrganizationRole,
    actor: Authenticated,
    meta: RequestMeta,
  ): Promise<void> {
    this.assertRoleAllowed(access.organization, role);
    const target = await this.requireMember(access.organization.id, targetUserId);
    if (target.role === role) return;
    this.assertCanManage(access, target.role, role);
    await this.database.db.transaction(async (tx) => {
      await tx
        .update(memberships)
        .set({ role })
        .where(
          and(
            eq(memberships.organizationId, access.organization.id),
            eq(memberships.userId, targetUserId),
          ),
        );
      if (target.role === 'owner') await this.assertOwnerRemains(tx, access.organization.id);
    });
    await this.audit.record({
      action: 'organization.member_role_changed',
      actorUserId: actor.user.id,
      targetType: 'user',
      targetId: targetUserId,
      ip: meta.ip,
      metadata: { organizationId: access.organization.id, from: target.role, to: role },
    });
  }

  async removeMember(
    access: OrganizationAccess,
    targetUserId: string,
    actor: Authenticated,
    meta: RequestMeta,
  ): Promise<void> {
    const target = await this.requireMember(access.organization.id, targetUserId);
    this.assertCanManage(access, target.role);
    await this.database.db.transaction(async (tx) => {
      await tx
        .delete(memberships)
        .where(
          and(
            eq(memberships.organizationId, access.organization.id),
            eq(memberships.userId, targetUserId),
          ),
        );
      if (target.role === 'owner') await this.assertOwnerRemains(tx, access.organization.id);
    });
    await this.audit.record({
      action: 'organization.member_removed',
      actorUserId: actor.user.id,
      targetType: 'user',
      targetId: targetUserId,
      ip: meta.ip,
      metadata: { organizationId: access.organization.id, role: target.role },
    });
  }

  async listByStatus(status: OrganizationStatus): Promise<Organization[]> {
    const rows = await this.database.db
      .select()
      .from(organizations)
      .where(eq(organizations.status, status))
      .orderBy(desc(organizations.createdAt))
      .limit(200);
    return rows.map((row) => this.toDto(row));
  }

  /** Platform staff decision. Notes are required when rejecting or suspending. */
  async review(
    organizationId: string,
    input: ReviewOrganizationRequest,
    reviewer: Authenticated,
    meta: RequestMeta,
  ): Promise<Organization> {
    const transition = REVIEW_TRANSITIONS[input.decision];
    const notes = input.notes?.trim() || null;
    if (input.decision !== 'approve' && !notes) {
      throw new ApiException(
        'VALIDATION_FAILED',
        'Explain the decision in notes',
        HttpStatus.BAD_REQUEST,
      );
    }
    const [current] = await this.database.db
      .select()
      .from(organizations)
      .where(eq(organizations.id, organizationId))
      .limit(1);
    if (!current)
      throw new ApiException('NOT_FOUND', 'Organization not found', HttpStatus.NOT_FOUND);
    if (!transition.from.includes(current.status)) {
      throw ApiException.conflict(
        `Cannot ${input.decision} an organization that is ${current.status}`,
        'ORGANIZATION_WRONG_STATUS',
      );
    }
    // Approving asks for the company's papers when the platform requires them (ADR-204).
    if (input.decision === 'approve')
      await this.documents.assertCompleteForApproval(organizationId);
    const [updated] = await this.database.db
      .update(organizations)
      .set({
        status: transition.to,
        reviewedBy: reviewer.user.id,
        reviewedAt: new Date(),
        reviewNotes: notes,
      })
      .where(and(eq(organizations.id, organizationId), eq(organizations.status, current.status)))
      .returning();
    if (!updated)
      throw ApiException.conflict('The organization changed, reload and retry', 'RELOAD_AND_RETRY');
    await this.audit.record({
      action: `organization.${input.decision === 'approve' ? 'approved' : input.decision === 'reject' ? 'rejected' : 'suspended'}`,
      actorUserId: reviewer.user.id,
      targetType: 'organization',
      targetId: organizationId,
      ip: meta.ip,
      metadata: { from: current.status, to: transition.to },
    });
    const name = updated.tradeName ?? updated.legalName;
    this.notifications.later(async () => ({
      kind: 'organization_reviewed',
      userIds: (
        await this.database.db
          .select({ userId: memberships.userId })
          .from(memberships)
          .where(and(eq(memberships.organizationId, organizationId), eq(memberships.role, 'owner')))
      ).map((m) => m.userId),
      app: 'transport',
      email: true,
      text: (m) => m.organizationReviewed(name, input.decision, notes),
      reference: { key: 'organizationId', id: organizationId },
    }));
    return this.toDto(updated);
  }

  summary(organization: OrganizationRow, role: OrganizationRole): OrganizationMembershipSummary {
    return {
      organization: this.toDto(organization),
      role,
      permissions: [...ROLE_PERMISSIONS[role]],
    };
  }

  toDto(row: OrganizationRow): Organization {
    return {
      id: row.id,
      type: row.type,
      legalName: row.legalName,
      tradeName: row.tradeName,
      brandLogoUrl:
        row.brandLogoKey && ['active', 'pending_review'].includes(row.status)
          ? `/api/v1/organizations/${row.id}/brand-logo/file`
          : null,
      rif: row.rif,
      status: row.status,
      phone: row.phone,
      email: row.email,
      state: row.state,
      city: row.city,
      operatedByPlatform: row.operatedByPlatform,
      createdAt: row.createdAt.toISOString(),
    };
  }

  /**
   * Only owners may grant, change or remove the owner and admin roles: an admin manages the
   * operating staff, never their peers or bosses (an admin could otherwise remove the other admins
   * or appoint accomplices with access to the money).
   */
  assertCanManage(
    access: OrganizationAccess,
    targetRole: OrganizationRole,
    newRole?: OrganizationRole,
  ): void {
    if (access.membership.role === 'owner') return;
    const touchesOwner = targetRole === 'owner' || newRole === 'owner';
    if (touchesOwner) {
      throw new ApiException('FORBIDDEN', 'Only an owner can manage owners', HttpStatus.FORBIDDEN);
    }
    if (targetRole === 'admin' || newRole === 'admin') {
      throw new ApiException(
        'FORBIDDEN',
        'Only an owner can manage administrators',
        HttpStatus.FORBIDDEN,
        'MANAGE_ADMINS_OWNER_ONLY',
      );
    }
  }

  assertRoleAllowed(organization: OrganizationRow, role: OrganizationRole): void {
    if (!roleAllowedFor(organization.type, role)) {
      throw new ApiException(
        'VALIDATION_FAILED',
        `Role ${role} does not exist in a ${organization.type}`,
        HttpStatus.BAD_REQUEST,
      );
    }
  }

  private async requireMember(organizationId: string, userId: string) {
    const [member] = await this.database.db
      .select()
      .from(memberships)
      .where(and(eq(memberships.organizationId, organizationId), eq(memberships.userId, userId)))
      .limit(1);
    if (!member) throw new ApiException('NOT_FOUND', 'Member not found', HttpStatus.NOT_FOUND);
    return member;
  }

  /** Runs inside the transaction that removed/demoted an owner; aborts it if none would remain. */
  private async assertOwnerRemains(tx: Transaction, organizationId: string): Promise<void> {
    const [owners] = await tx
      .select({ total: count() })
      .from(memberships)
      .where(and(eq(memberships.organizationId, organizationId), eq(memberships.role, 'owner')));
    if ((owners?.total ?? 0) === 0) {
      throw ApiException.conflict('An organization must keep at least one owner', 'LAST_OWNER');
    }
  }

  private requireRif(input: string): string {
    const rif = normalizeRif(input);
    if (!rif)
      throw new ApiException(
        'VALIDATION_FAILED',
        'Enter a valid RIF, e.g. J-12345678-9',
        HttpStatus.BAD_REQUEST,
      );
    return rif;
  }

  private contactFields(input: UpdateOrganizationRequest) {
    const fields: Partial<
      Pick<OrganizationRow, 'tradeName' | 'phone' | 'email' | 'state' | 'city'>
    > = {};
    if (input.tradeName !== undefined) fields.tradeName = input.tradeName.trim() || null;
    if (input.state !== undefined) fields.state = input.state.trim() || null;
    if (input.city !== undefined) fields.city = input.city.trim() || null;
    if (input.phone !== undefined) {
      const phone = input.phone.trim() ? normalizePhone(input.phone) : null;
      if (input.phone.trim() && !phone)
        throw new ApiException(
          'VALIDATION_FAILED',
          'Enter a valid phone number',
          HttpStatus.BAD_REQUEST,
        );
      fields.phone = phone;
    }
    if (input.email !== undefined) {
      const email = input.email.trim() ? normalizeEmail(input.email) : null;
      if (input.email.trim() && !email)
        throw new ApiException(
          'VALIDATION_FAILED',
          'Enter a valid e-mail address',
          HttpStatus.BAD_REQUEST,
        );
      fields.email = email;
    }
    return fields;
  }
}
