import { HttpStatus, Injectable } from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';
import {
  MAX_PENDING_STOP_PROPOSALS,
  insideVenezuela,
  rolesWith,
  type AdminStopProposal,
  type ApproveStopProposalInput,
  type Stop,
  type StopProposal,
  type StopProposalInput,
  type StopProposalStatus,
} from '@vtp/shared-types';
import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { ApiException } from '../../common/errors/api.exception.js';
import { DatabaseService } from '../../database/database.service.js';
import { AuditService } from '../audit/audit.service.js';
import { users } from '../identity/identity.schema.js';
import type { Authenticated, RequestMeta } from '../identity/sessions.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { memberships } from '../organizations/organizations.schema.js';
import { stopProposals, stops, type StopProposalRow } from './network.schema.js';
import { StopsService, toSummary } from './stops.service.js';
import { ZonesService } from './zones.service.js';
import { DispatchService } from '../dispatch/dispatch.service.js';

const DRIVING_ROLES = rolesWith('trips.drive');
/** Stops listed as «already near» in the review: within this distance of the proposed point. */
const NEARBY_KM = 15;
const NEARBY_LIMIT = 6;

const invalid = (message: string) =>
  new ApiException('VALIDATION_FAILED', message, HttpStatus.BAD_REQUEST);
const notFound = () => new ApiException('NOT_FOUND', 'Proposal not found', HttpStatus.NOT_FOUND);

/**
 * Localities that are not in the catalog (ADR-320). A driver marks the point on a map; VTP
 * approves it (a stop, in a zone), joins it to a stop that already exists, or rejects it.
 */
@Injectable()
export class StopProposalsService {
  constructor(
    private readonly database: DatabaseService,
    private readonly stopsService: StopsService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
    private readonly zones: ZonesService,
    private readonly modules: ModuleRef,
  ) {}

  /**
   * Departures to a locality in review hang from a provisional stop (ADR-321). Network cannot
   * import dispatch (dispatch imports network), so the service is looked up when needed.
   */
  private async settle(
    row: StopProposalRow,
    outcome: 'approved' | 'merged' | 'rejected',
    reason: string,
    actor: Authenticated,
    meta: RequestMeta,
  ): Promise<void> {
    if (!row.stopId) return;
    const dispatch = this.modules.get(DispatchService, { strict: false });
    await dispatch.settleProvisional(row.stopId, outcome, reason, actor, meta);
  }

  /** Whoever drives for an organization (the independents' line included) may propose. */
  private async assertDriver(userId: string): Promise<void> {
    const [row] = await this.database.db
      .select({ userId: memberships.userId })
      .from(memberships)
      .where(and(eq(memberships.userId, userId), inArray(memberships.role, DRIVING_ROLES)))
      .limit(1);
    if (!row) {
      throw new ApiException(
        'FORBIDDEN',
        'Only drivers can propose a locality',
        HttpStatus.FORBIDDEN,
      );
    }
  }

  async mine(userId: string): Promise<StopProposal[]> {
    const rows = await this.database.db
      .select()
      .from(stopProposals)
      .where(eq(stopProposals.proposedBy, userId))
      .orderBy(desc(stopProposals.createdAt))
      .limit(50);
    return this.withStops(rows);
  }

  async propose(
    actor: Authenticated,
    input: StopProposalInput,
    meta: RequestMeta,
  ): Promise<StopProposal> {
    await this.assertDriver(actor.user.id);
    if (!insideVenezuela(input.latitude, input.longitude)) {
      throw invalid('The point is outside Venezuela');
    }
    const name = input.name.trim();
    const city = input.city.trim();
    const [pending] = await this.database.db
      .select({ count: sql<number>`count(*)::int` })
      .from(stopProposals)
      .where(and(eq(stopProposals.proposedBy, actor.user.id), eq(stopProposals.status, 'pending')));
    if ((pending?.count ?? 0) >= MAX_PENDING_STOP_PROPOSALS) {
      throw ApiException.conflict('Too many proposals under review', 'TOO_MANY_STOP_PROPOSALS');
    }
    const [taken] = await this.database.db
      .select({ id: stops.id })
      .from(stops)
      .where(
        and(sql`lower(${stops.name}) = lower(${name})`, sql`lower(${stops.city}) = lower(${city})`),
      )
      .limit(1);
    if (taken) {
      throw ApiException.conflict('A stop with this name already exists', 'STOP_NAME_TAKEN');
    }
    const [row] = await this.database.db
      .insert(stopProposals)
      .values({
        proposedBy: actor.user.id,
        name,
        city,
        state: input.state.trim(),
        address: input.address?.trim() || null,
        location:
          sql`ST_SetSRID(ST_MakePoint(${input.longitude}, ${input.latitude}), 4326)` as never,
        note: input.note?.trim() || null,
      })
      .returning();
    await this.record('stop_proposal.created', actor, row!.id, meta);
    return (await this.withStops([row!]))[0]!;
  }

  /** The review queue, oldest first for what is pending. */
  async list(status: StopProposalStatus | undefined): Promise<AdminStopProposal[]> {
    const rows = await this.database.db
      .select()
      .from(stopProposals)
      .where(status ? eq(stopProposals.status, status) : undefined)
      .orderBy(
        status === 'pending' || !status ? stopProposals.createdAt : desc(stopProposals.reviewedAt),
      )
      .limit(100);
    const proposals = await this.withStops(rows);
    const people = rows.length
      ? await this.database.db
          .select({
            id: users.id,
            firstName: users.firstName,
            lastName: users.lastName,
            email: users.email,
            phone: users.phone,
          })
          .from(users)
          .where(inArray(users.id, [...new Set(rows.map((r) => r.proposedBy))]))
      : [];
    const byId = new Map(people.map((p) => [p.id, p]));
    return Promise.all(
      proposals.map(async (proposal, index) => {
        const person = byId.get(rows[index]!.proposedBy);
        return {
          ...proposal,
          proposedBy: {
            id: rows[index]!.proposedBy,
            name: [person?.firstName, person?.lastName].filter(Boolean).join(' ') || '—',
            email: person?.email ?? null,
            phone: person?.phone ?? null,
          },
          nearby:
            proposal.status === 'pending'
              ? await this.nearbyStops(proposal.latitude, proposal.longitude)
              : [],
        };
      }),
    );
  }

  async approve(
    id: string,
    input: ApproveStopProposalInput,
    actor: Authenticated,
    meta: RequestMeta,
  ): Promise<StopProposal> {
    const row = await this.pending(id);
    const name = input.name?.trim() || row.name;
    const city = input.city?.trim() || row.city;
    const state = input.state?.trim() || row.state;
    let stop: Stop;
    if (row.stopId) {
      // Departures were already published to this provisional stop: it becomes the real one,
      // with the same id, so they keep pointing at it.
      const zoneId =
        input.zoneId !== undefined
          ? input.zoneId
          : await this.zones.zoneAt(row.location.y, row.location.x);
      stop = await this.stopsService.update(row.stopId, { name, city, state, zoneId }, actor, meta);
      await this.database.db
        .update(stops)
        .set({ provisional: false })
        .where(eq(stops.id, row.stopId));
    } else {
      stop = await this.stopsService.create(
        {
          kind: 'stop',
          name,
          city,
          state,
          address: row.address,
          latitude: row.location.y,
          longitude: row.location.x,
          ...(input.zoneId !== undefined ? { zoneId: input.zoneId } : {}),
        },
        actor,
        meta,
      );
    }
    const done = await this.decide(row, 'approved', actor, { stopId: stop.id, reviewNote: null });
    await this.record('stop_proposal.approved', actor, id, meta, { stopId: stop.id });
    this.tell(row, 'approved', stop.name, null);
    return done;
  }

  async merge(
    id: string,
    stopId: string,
    actor: Authenticated,
    meta: RequestMeta,
  ): Promise<StopProposal> {
    const row = await this.pending(id);
    const [stop] = await this.database.db.select().from(stops).where(eq(stops.id, stopId));
    if (!stop) throw invalid('stopId is not a stop');
    if (stop.provisional) throw invalid('Choose a stop that is already confirmed');
    const done = await this.decide(row, 'merged', actor, { stopId, reviewNote: null });
    await this.settle(row, 'merged', '', actor, meta);
    await this.record('stop_proposal.merged', actor, id, meta, { stopId });
    this.tell(row, 'merged', row.name, `${stop.name} (${stop.city})`);
    return done;
  }

  async reject(
    id: string,
    reason: string,
    actor: Authenticated,
    meta: RequestMeta,
  ): Promise<StopProposal> {
    const row = await this.pending(id);
    const done = await this.decide(row, 'rejected', actor, {
      stopId: null,
      reviewNote: reason.trim(),
    });
    await this.settle(
      row,
      'rejected',
      `La localidad ${row.name} no fue aprobada: ${reason.trim()}`,
      actor,
      meta,
    );
    await this.record('stop_proposal.rejected', actor, id, meta);
    this.tell(row, 'rejected', row.name, reason.trim());
    return done;
  }

  private async pending(id: string): Promise<StopProposalRow> {
    const [row] = await this.database.db
      .select()
      .from(stopProposals)
      .where(eq(stopProposals.id, id));
    if (!row) throw notFound();
    if (row.status !== 'pending') {
      throw ApiException.conflict('This proposal was already answered', 'STOP_PROPOSAL_DECIDED');
    }
    return row;
  }

  /** Closes a pending proposal; `where status = pending` keeps two reviewers from both deciding. */
  private async decide(
    row: StopProposalRow,
    status: Exclude<StopProposalStatus, 'pending'>,
    actor: Authenticated,
    result: { stopId: string | null; reviewNote: string | null },
  ): Promise<StopProposal> {
    const [updated] = await this.database.db
      .update(stopProposals)
      .set({ status, ...result, reviewedBy: actor.user.id, reviewedAt: new Date() })
      .where(and(eq(stopProposals.id, row.id), eq(stopProposals.status, 'pending')))
      .returning();
    if (!updated) {
      throw ApiException.conflict('This proposal was already answered', 'STOP_PROPOSAL_DECIDED');
    }
    return (await this.withStops([updated]))[0]!;
  }

  private async nearbyStops(latitude: number, longitude: number) {
    const found = await this.stopsService.nearby({ latitude, longitude, radiusKm: NEARBY_KM });
    // Provisional stops are other proposals in review, not places to join a proposal to.
    return found
      .filter((s) => !s.provisional)
      .slice(0, NEARBY_LIMIT)
      .map((s) => ({
        id: s.id,
        kind: s.kind,
        name: s.name,
        city: s.city,
        state: s.state,
        latitude: s.latitude,
        longitude: s.longitude,
        distanceKm: s.distanceKm,
      }));
  }

  private async withStops(rows: StopProposalRow[]): Promise<StopProposal[]> {
    const ids = rows.map((r) => r.stopId).filter((id): id is string => !!id);
    const found = ids.length
      ? await this.database.db.select().from(stops).where(inArray(stops.id, ids))
      : [];
    const byId = new Map(found.map((s) => [s.id, toSummary(s)]));
    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      city: row.city,
      state: row.state,
      address: row.address,
      latitude: row.location.y,
      longitude: row.location.x,
      note: row.note,
      status: row.status,
      reviewNote: row.reviewNote,
      stop: row.stopId ? (byId.get(row.stopId) ?? null) : null,
      createdAt: row.createdAt.toISOString(),
      reviewedAt: row.reviewedAt?.toISOString() ?? null,
    }));
  }

  private tell(
    row: StopProposalRow,
    step: 'approved' | 'merged' | 'rejected',
    name: string,
    detail: string | null,
  ) {
    this.notifications.send({
      kind: 'stop_proposal_decided',
      userIds: [row.proposedBy],
      app: 'transport',
      text: (m) => m.stopProposalDecided(step, name, detail),
    });
  }

  private async record(
    action: string,
    actor: Authenticated,
    id: string,
    meta: RequestMeta,
    metadata?: Record<string, unknown>,
  ) {
    await this.audit.record({
      action,
      actorUserId: actor.user.id,
      targetType: 'stop_proposal',
      targetId: id,
      ip: meta.ip,
      metadata,
    });
  }
}
