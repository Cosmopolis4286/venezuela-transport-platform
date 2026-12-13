import { HttpStatus, Injectable } from '@nestjs/common';
import { ORGANIZATION_ROLES, rolesWith, type TerminalLink } from '@vtp/shared-types';
import { and, desc, eq, inArray, or } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { ApiException } from '../../common/errors/api.exception.js';
import { DatabaseService } from '../../database/database.service.js';
import { AuditService } from '../audit/audit.service.js';
import type { RequestMeta } from '../identity/sessions.service.js';
import type { OrganizationAccess } from '../organizations/organization-access.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { memberships, organizations } from '../organizations/organizations.schema.js';
import { terminalLinks } from './terminal-links.schema.js';

const name = (o: { tradeName: string | null; legalName: string }) => o.tradeName ?? o.legalName;
const notFound = () =>
  new ApiException('NOT_FOUND', 'Link not found for this organization', HttpStatus.NOT_FOUND);

/** Which lines operate at which terminal (ADR-091). */
@Injectable()
export class TerminalLinksService {
  constructor(
    private readonly database: DatabaseService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
  ) {}

  /**
   * Whether a reader of `access`'s organization may read a code of `ownerOrganizationId`
   * (ADR-090/091): their own organization's, or, for an active terminal, the one of a line with
   * an active link to that terminal. Everyone else gets "not found".
   */
  async mayRead(access: OrganizationAccess, ownerOrganizationId: string): Promise<boolean> {
    if (access.organization.id === ownerOrganizationId) return true;
    if (access.organization.type !== 'terminal' || access.organization.status !== 'active') {
      return false;
    }
    const [link] = await this.database.db
      .select({ id: terminalLinks.id })
      .from(terminalLinks)
      .where(
        and(
          eq(terminalLinks.terminalOrganizationId, access.organization.id),
          eq(terminalLinks.lineOrganizationId, ownerOrganizationId),
          eq(terminalLinks.status, 'active'),
        ),
      )
      .limit(1);
    return Boolean(link);
  }

  /** The active terminals a line can ask (names only). */
  async terminals(): Promise<{ id: string; name: string }[]> {
    const rows = await this.database.db
      .select()
      .from(organizations)
      .where(and(eq(organizations.type, 'terminal'), eq(organizations.status, 'active')))
      .orderBy(organizations.legalName)
      .limit(200);
    return rows.map((o) => ({ id: o.id, name: name(o) }));
  }

  /** Links of the organization, as the line or as the terminal, newest first. */
  async list(access: OrganizationAccess): Promise<TerminalLink[]> {
    const terminal = alias(organizations, 'terminal');
    const line = alias(organizations, 'line');
    const rows = await this.database.db
      .select({ link: terminalLinks, terminal, line })
      .from(terminalLinks)
      .innerJoin(terminal, eq(terminal.id, terminalLinks.terminalOrganizationId))
      .innerJoin(line, eq(line.id, terminalLinks.lineOrganizationId))
      .where(
        or(
          eq(terminalLinks.terminalOrganizationId, access.organization.id),
          eq(terminalLinks.lineOrganizationId, access.organization.id),
        ),
      )
      .orderBy(desc(terminalLinks.createdAt))
      .limit(200);
    return rows.map((r) => ({
      id: r.link.id,
      terminal: { id: r.terminal.id, name: name(r.terminal) },
      line: { id: r.line.id, name: name(r.line) },
      status: r.link.status,
      createdAt: r.link.createdAt.toISOString(),
      acceptedAt: r.link.acceptedAt?.toISOString() ?? null,
      endedAt: r.link.endedAt?.toISOString() ?? null,
    }));
  }

  /** A line asks to operate at a terminal. */
  async request(
    access: OrganizationAccess,
    terminalOrganizationId: string,
    actorUserId: string,
    meta: RequestMeta,
  ): Promise<void> {
    if (access.organization.type === 'terminal') {
      throw ApiException.conflict('A terminal cannot ask another terminal', 'NOT_A_TERMINAL');
    }
    const [terminal] = await this.database.db
      .select({ id: organizations.id })
      .from(organizations)
      .where(
        and(
          eq(organizations.id, terminalOrganizationId),
          eq(organizations.type, 'terminal'),
          eq(organizations.status, 'active'),
        ),
      );
    if (!terminal)
      throw ApiException.conflict('That organization is not an active terminal', 'NOT_A_TERMINAL');
    const [created] = await this.database.db
      .insert(terminalLinks)
      .values({
        terminalOrganizationId,
        lineOrganizationId: access.organization.id,
        requestedByUserId: actorUserId,
      })
      .onConflictDoNothing()
      .returning({ id: terminalLinks.id });
    if (!created) {
      throw ApiException.conflict('There is already an open link', 'TERMINAL_LINK_EXISTS');
    }
    await this.audit.record({
      action: 'terminal_link.requested',
      actorUserId,
      targetType: 'terminal_link',
      targetId: created.id,
      ip: meta.ip,
      metadata: { terminalOrganizationId, lineOrganizationId: access.organization.id },
    });
    this.notify(terminalOrganizationId, 'requested', name(access.organization));
  }

  /** The terminal accepts a pending request. */
  async accept(
    access: OrganizationAccess,
    linkId: string,
    actorUserId: string,
    meta: RequestMeta,
  ): Promise<void> {
    const [link] = await this.database.db
      .select()
      .from(terminalLinks)
      .where(
        and(
          eq(terminalLinks.id, linkId),
          eq(terminalLinks.terminalOrganizationId, access.organization.id),
        ),
      );
    if (!link) throw notFound();
    if (link.status !== 'pending') {
      throw ApiException.conflict('This request was already answered', 'TERMINAL_LINK_NOT_PENDING');
    }
    const [updated] = await this.database.db
      .update(terminalLinks)
      .set({ status: 'active', acceptedAt: new Date() })
      .where(and(eq(terminalLinks.id, linkId), eq(terminalLinks.status, 'pending')))
      .returning({ id: terminalLinks.id });
    if (!updated) {
      throw ApiException.conflict('This request was already answered', 'TERMINAL_LINK_NOT_PENDING');
    }
    await this.audit.record({
      action: 'terminal_link.accepted',
      actorUserId,
      targetType: 'terminal_link',
      targetId: linkId,
      ip: meta.ip,
      metadata: {
        terminalOrganizationId: link.terminalOrganizationId,
        lineOrganizationId: link.lineOrganizationId,
      },
    });
    this.notify(link.lineOrganizationId, 'accepted', name(access.organization));
  }

  /** Either side ends a pending (declines/withdraws) or active link. */
  async end(
    access: OrganizationAccess,
    linkId: string,
    actorUserId: string,
    meta: RequestMeta,
  ): Promise<void> {
    const [link] = await this.database.db
      .select()
      .from(terminalLinks)
      .where(
        and(
          eq(terminalLinks.id, linkId),
          or(
            eq(terminalLinks.terminalOrganizationId, access.organization.id),
            eq(terminalLinks.lineOrganizationId, access.organization.id),
          ),
        ),
      );
    if (!link) throw notFound();
    if (link.status === 'ended') return;
    await this.database.db
      .update(terminalLinks)
      .set({ status: 'ended', endedAt: new Date(), endedByUserId: actorUserId })
      .where(eq(terminalLinks.id, linkId));
    await this.audit.record({
      action: 'terminal_link.ended',
      actorUserId,
      targetType: 'terminal_link',
      targetId: linkId,
      ip: meta.ip,
      metadata: {
        byOrganizationId: access.organization.id,
        terminalOrganizationId: link.terminalOrganizationId,
        lineOrganizationId: link.lineOrganizationId,
        wasStatus: link.status,
      },
    });
    const byTerminal = access.organization.id === link.terminalOrganizationId;
    const other = byTerminal ? link.lineOrganizationId : link.terminalOrganizationId;
    const event =
      link.status === 'pending' ? (byTerminal ? 'declined' : 'withdrawn') : ('ended' as const);
    this.notify(other, event, name(access.organization));
  }

  /** Tells who runs `toOrganizationId` that the link with `fromName` changed (push and e-mail). */
  private notify(
    toOrganizationId: string,
    event: 'requested' | 'accepted' | 'declined' | 'withdrawn' | 'ended',
    fromName: string,
  ): void {
    const managers = [...new Set(['owner' as const, ...rolesWith('organization.manage')])].filter(
      (role) => (ORGANIZATION_ROLES as readonly string[]).includes(role),
    );
    this.notifications.later(async () => ({
      kind: 'terminal_link_changed',
      userIds: (
        await this.database.db
          .select({ userId: memberships.userId })
          .from(memberships)
          .where(
            and(
              eq(memberships.organizationId, toOrganizationId),
              inArray(memberships.role, managers),
            ),
          )
      ).map((m) => m.userId),
      app: 'transport',
      email: true,
      text: (m) => m.terminalLinkChanged(event, fromName),
      reference: { key: 'organizationId', id: toOrganizationId },
    }));
  }
}
