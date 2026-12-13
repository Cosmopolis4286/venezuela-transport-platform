import { HttpStatus, Injectable } from '@nestjs/common';
import type { OfflineBoardingIncident } from '@vtp/shared-types';
import { and, desc, eq, exists, inArray, notExists, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { ApiException } from '../../common/errors/api.exception.js';
import { DatabaseService } from '../../database/database.service.js';
import { auditEvents } from '../audit/audit.schema.js';
import { users } from '../identity/identity.schema.js';
import type { Authenticated, RequestMeta } from '../identity/sessions.service.js';
import { routes } from '../network/network.schema.js';
import { organizations } from '../organizations/organizations.schema.js';
import { bookingPassengers, trips } from './bookings.schema.js';
import { offlineIncidentReports, offlineIncidentReviews } from './offline-incidents.schema.js';
import type { ReviewOfflineBoardingIncidentDto } from './bookings.dto.js';

const REPORTED = 'ticket.offline_rejected_reassigned';
const REVIEWED = 'ticket.offline_reassignment_reviewed';
const REVIEWED_LIMIT = 200;

const fullName = (u?: { firstName: string | null; lastName: string | null } | null) =>
  [u?.firstName, u?.lastName].filter(Boolean).join(' ') || null;

/**
 * Offline boardings rejected because the trip was reassigned (ADR-049). Each is an audit event;
 * staff decide whether to accept the report administratively, and each decision is another audit
 * event (the first one is final). Reviewing never marks a ticket as boarded or touches money.
 */
@Injectable()
export class OfflineIncidentsService {
  constructor(private readonly database: DatabaseService) {}

  /** All pending first, followed by the 200 most recently reviewed incidents. */
  async list(): Promise<OfflineBoardingIncident[]> {
    const syncing = alias(users, 'syncing_driver');
    const reviewedEvent = alias(auditEvents, 'reviewed_event');
    const [pendingReports, reviewedReports] = await Promise.all([
      this.database.db
        .select({ event: auditEvents, formerDriver: syncing })
        .from(auditEvents)
        .leftJoin(syncing, eq(syncing.id, auditEvents.actorUserId))
        .where(
          and(
            eq(auditEvents.action, REPORTED),
            notExists(
              this.database.db
                .select({ id: reviewedEvent.id })
                .from(reviewedEvent)
                .where(
                  and(
                    eq(reviewedEvent.action, REVIEWED),
                    eq(reviewedEvent.targetId, sql<string>`${auditEvents.id}::text`),
                  ),
                ),
            ),
          ),
        )
        .orderBy(desc(auditEvents.createdAt)),
      this.database.db
        .select({ event: auditEvents, formerDriver: syncing })
        .from(auditEvents)
        .leftJoin(syncing, eq(syncing.id, auditEvents.actorUserId))
        .where(
          and(
            eq(auditEvents.action, REPORTED),
            exists(
              this.database.db
                .select({ id: reviewedEvent.id })
                .from(reviewedEvent)
                .where(
                  and(
                    eq(reviewedEvent.action, REVIEWED),
                    eq(reviewedEvent.targetId, sql<string>`${auditEvents.id}::text`),
                  ),
                ),
            ),
          ),
        )
        .orderBy(desc(auditEvents.createdAt))
        .limit(REVIEWED_LIMIT),
    ]);
    const reports = [...pendingReports, ...reviewedReports];
    if (!reports.length) return [];
    const ids = reports.map((r) => r.event.id);
    const decisions = await this.database.db
      .select({ event: auditEvents, reviewer: users })
      .from(auditEvents)
      .leftJoin(users, eq(users.id, auditEvents.actorUserId))
      .where(and(eq(auditEvents.action, REVIEWED), inArray(auditEvents.targetId, ids)))
      .orderBy(auditEvents.createdAt);
    // The first decision stands: later ones are refused, but an older record could hold several.
    const decisionOf = new Map<string, (typeof decisions)[number]>();
    for (const d of decisions) {
      if (d.event.targetId && !decisionOf.has(d.event.targetId))
        decisionOf.set(d.event.targetId, d);
    }

    const meta = (r: (typeof reports)[number]) => r.event.metadata ?? {};
    const text = (value: unknown) => (typeof value === 'string' ? value : '');
    const wanted = (key: string) => [
      ...new Set(reports.map((r) => text(meta(r)[key])).filter(Boolean)),
    ];
    const uuid = /^[0-9a-f-]{36}$/i;
    const only = (list: string[]) => list.filter((v) => uuid.test(v));
    const [orgRows, driverRows, tripRows, passengerRows] = await Promise.all([
      this.database.db
        .select({
          id: organizations.id,
          tradeName: organizations.tradeName,
          legalName: organizations.legalName,
        })
        .from(organizations)
        .where(inArray(organizations.id, only(wanted('organizationId')))),
      this.database.db
        .select({ id: users.id, firstName: users.firstName, lastName: users.lastName })
        .from(users)
        .where(inArray(users.id, only(wanted('assignedDriverUserId')))),
      this.database.db
        .select({ id: trips.id, serviceDate: trips.serviceDate, routeName: routes.name })
        .from(trips)
        .innerJoin(routes, eq(routes.id, trips.routeId))
        .where(inArray(trips.id, only(wanted('tripId')))),
      this.database.db
        .select({
          id: bookingPassengers.id,
          firstName: bookingPassengers.firstName,
          lastName: bookingPassengers.lastName,
        })
        .from(bookingPassengers)
        .where(inArray(bookingPassengers.id, only(wanted('passengerId')))),
    ]);
    const orgs = new Map(orgRows.map((o) => [o.id, o.tradeName ?? o.legalName]));
    const drivers = new Map(driverRows.map((d) => [d.id, fullName(d)]));
    const tripsById = new Map(tripRows.map((t) => [t.id, t]));
    const passengers = new Map(passengerRows.map((p) => [p.id, fullName(p)]));

    const incidents = reports.flatMap((r): OfflineBoardingIncident[] => {
      const m = meta(r);
      const tripId = text(m.tripId);
      const passengerId = text(m.passengerId);
      const organizationId = text(m.organizationId);
      const assignedDriverUserId = text(m.assignedDriverUserId);
      const attemptedBoardedAt = text(m.attemptedBoardedAt);
      if (!tripId || !passengerId || !organizationId || !assignedDriverUserId) return [];
      const decision = decisionOf.get(r.event.id);
      const dm = decision?.event.metadata ?? {};
      const trip = tripsById.get(tripId);
      return [
        {
          id: r.event.id,
          createdAt: r.event.createdAt.toISOString(),
          organizationId,
          organizationName: orgs.get(organizationId) ?? null,
          tripId,
          routeName: trip?.routeName ?? null,
          serviceDate: trip?.serviceDate ?? null,
          passengerId,
          passengerName: passengers.get(passengerId) ?? null,
          assignedDriverUserId,
          assignedDriverName: drivers.get(assignedDriverUserId) ?? null,
          attemptedBoardedAt,
          formerDriverName: fullName(r.formerDriver),
          decision: decision ? (text(dm.decision) as OfflineBoardingIncident['decision']) : null,
          notes: decision ? text(dm.notes) || null : null,
          reviewedAt: decision?.event.createdAt.toISOString() ?? null,
          reviewerName: decision ? fullName(decision.reviewer) : null,
        },
      ];
    });
    // Pending ones first, so an old pending report is not buried by recent reviewed ones.
    return [...incidents.filter((i) => !i.decision), ...incidents.filter((i) => i.decision)];
  }

  /**
   * Persist one reassignment report and its audit event atomically. The composite primary key
   * makes retries idempotent even when two device sync requests arrive concurrently.
   */
  async recordReassignment(input: {
    actorUserId: string;
    passengerId: string;
    assignedDriverUserId: string;
    bookingId: string;
    organizationId: string;
    tripId: string;
    attemptedBoardedAt: string;
    ip?: string | null;
  }): Promise<void> {
    await this.database.db.transaction(async (tx) => {
      const [claim] = await tx
        .insert(offlineIncidentReports)
        .values({
          actorUserId: input.actorUserId,
          passengerId: input.passengerId,
          assignedDriverUserId: input.assignedDriverUserId,
        })
        .onConflictDoNothing()
        .returning({ passengerId: offlineIncidentReports.passengerId });
      if (!claim) return;
      await tx.insert(auditEvents).values({
        action: REPORTED,
        actorUserId: input.actorUserId,
        targetType: 'booking',
        targetId: input.bookingId,
        ip: input.ip ?? null,
        metadata: {
          organizationId: input.organizationId,
          tripId: input.tripId,
          passengerId: input.passengerId,
          assignedDriverUserId: input.assignedDriverUserId,
          attemptedBoardedAt: input.attemptedBoardedAt,
        },
      });
    });
  }

  async review(
    incidentId: string,
    input: ReviewOfflineBoardingIncidentDto,
    auth: Authenticated,
    meta: RequestMeta,
  ): Promise<{ recorded: true }> {
    const result = await this.database.db.transaction(async (tx) => {
      const [incident] = await tx
        .select({ id: auditEvents.id })
        .from(auditEvents)
        .where(and(eq(auditEvents.id, incidentId), eq(auditEvents.action, REPORTED)));
      if (!incident) return 'missing' as const;

      // Keep pre-migration decisions final as well as protecting new concurrent reviews.
      const [existingDecision] = await tx
        .select({ id: auditEvents.id })
        .from(auditEvents)
        .where(and(eq(auditEvents.action, REVIEWED), eq(auditEvents.targetId, incidentId)))
        .limit(1);
      if (existingDecision) return 'reviewed' as const;

      const [claim] = await tx
        .insert(offlineIncidentReviews)
        .values({ incidentId })
        .onConflictDoNothing()
        .returning({ incidentId: offlineIncidentReviews.incidentId });
      if (!claim) return 'reviewed' as const;

      // The audit event and the one-review claim commit or roll back together. Never report
      // success if the audit write fails.
      await tx.insert(auditEvents).values({
        action: REVIEWED,
        actorUserId: auth.user.id,
        targetType: 'audit_event',
        targetId: incidentId,
        ip: meta.ip,
        metadata: { incidentId, decision: input.decision, notes: input.notes.trim() },
      });
      return 'recorded' as const;
    });

    if (result === 'missing') {
      throw new ApiException('NOT_FOUND', 'Incident not found', HttpStatus.NOT_FOUND);
    }
    if (result === 'reviewed') {
      throw ApiException.conflict(
        'This incident was already reviewed',
        'INCIDENT_ALREADY_REVIEWED',
      );
    }
    return { recorded: true };
  }
}
