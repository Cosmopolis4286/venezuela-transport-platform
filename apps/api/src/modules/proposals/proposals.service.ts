import { HttpStatus, Injectable } from '@nestjs/common';
import type { Proposal, ProposalInput, ProposalSummary } from '@vtp/shared-types';
import { desc, eq } from 'drizzle-orm';
import { ApiException } from '../../common/errors/api.exception.js';
import { DatabaseService } from '../../database/database.service.js';
import { AuditService } from '../audit/audit.service.js';
import { users } from '../identity/identity.schema.js';
import type { Authenticated, RequestMeta } from '../identity/sessions.service.js';
import { proposals, type ProposalRow } from './proposals.schema.js';

const notFound = () => new ApiException('NOT_FOUND', 'Proposal not found', HttpStatus.NOT_FOUND);

/** Proposals printed for transport companies (ADR-332): plain create, read, edit and delete. */
@Injectable()
export class ProposalsService {
  constructor(
    private readonly database: DatabaseService,
    private readonly audit: AuditService,
  ) {}

  async list(): Promise<ProposalSummary[]> {
    const rows = await this.database.db
      .select({
        id: proposals.id,
        title: proposals.title,
        companyName: proposals.companyName,
        updatedAt: proposals.updatedAt,
      })
      .from(proposals)
      .orderBy(desc(proposals.updatedAt))
      .limit(200);
    return rows.map((r) => ({ ...r, updatedAt: r.updatedAt.toISOString() }));
  }

  async get(id: string): Promise<Proposal> {
    const [row] = await this.database.db.select().from(proposals).where(eq(proposals.id, id));
    if (!row) throw notFound();
    return this.view(row);
  }

  async create(input: ProposalInput, auth: Authenticated, meta: RequestMeta): Promise<Proposal> {
    const [row] = await this.database.db
      .insert(proposals)
      .values({ ...input, createdByUserId: auth.user.id })
      .returning();
    await this.audit.record({
      action: 'proposal.created',
      actorUserId: auth.user.id,
      targetType: 'proposal',
      targetId: row!.id,
      ip: meta.ip,
      metadata: { companyName: input.companyName },
    });
    return this.view(row!);
  }

  async update(
    id: string,
    input: ProposalInput,
    auth: Authenticated,
    meta: RequestMeta,
  ): Promise<Proposal> {
    const [row] = await this.database.db
      .update(proposals)
      .set({ ...input, updatedAt: new Date() })
      .where(eq(proposals.id, id))
      .returning();
    if (!row) throw notFound();
    await this.audit.record({
      action: 'proposal.updated',
      actorUserId: auth.user.id,
      targetType: 'proposal',
      targetId: id,
      ip: meta.ip,
      metadata: { companyName: input.companyName },
    });
    return this.view(row);
  }

  async remove(id: string, auth: Authenticated, meta: RequestMeta): Promise<void> {
    const [row] = await this.database.db.delete(proposals).where(eq(proposals.id, id)).returning();
    if (!row) throw notFound();
    await this.audit.record({
      action: 'proposal.deleted',
      actorUserId: auth.user.id,
      targetType: 'proposal',
      targetId: id,
      ip: meta.ip,
      metadata: { companyName: row.companyName },
    });
  }

  private async view(row: ProposalRow): Promise<Proposal> {
    let createdBy: string | null = null;
    if (row.createdByUserId) {
      const [user] = await this.database.db
        .select({ firstName: users.firstName, lastName: users.lastName })
        .from(users)
        .where(eq(users.id, row.createdByUserId));
      createdBy = `${user?.firstName ?? ''} ${user?.lastName ?? ''}`.trim() || null;
    }
    const { createdByUserId: _by, createdAt, updatedAt, ...fields } = row;
    return {
      ...fields,
      createdAt: createdAt.toISOString(),
      updatedAt: updatedAt.toISOString(),
      createdBy,
    };
  }
}
