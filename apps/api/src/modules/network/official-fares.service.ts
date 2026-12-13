import { HttpStatus, Injectable } from '@nestjs/common';
import {
  aboveOfficial,
  fareInUsd,
  stretchKey,
  type Currency,
  type OfficialFare,
  type OfficialFareViolation,
  type RouteOfficialFare,
  type SetOfficialFareRequest,
  type TransportMode,
} from '@vtp/shared-types';
import { and, asc, eq, inArray, or } from 'drizzle-orm';
import { ApiException } from '../../common/errors/api.exception.js';
import { DatabaseService } from '../../database/database.service.js';
import { AuditService } from '../audit/audit.service.js';
import { recordChanges } from '../history/history.js';
import { BcvRatesService } from '../bcv-rates/bcv-rates.service.js';
import type { Authenticated, RequestMeta } from '../identity/sessions.service.js';
import { organizations } from '../organizations/organizations.schema.js';
import { officialFares, routeFares, routes, type OfficialFareRow } from './network.schema.js';
import { StopsService } from './stops.service.js';

const notFound = () =>
  new ApiException('NOT_FOUND', 'Official fare not found', HttpStatus.NOT_FOUND);

/**
 * Official fares (ADR-060): the municipality's fare of a stretch, set by platform staff. It is
 * compared with what each line charges, in US$ at the BCV rate of the day; it only informs.
 */
@Injectable()
export class OfficialFaresService {
  constructor(
    private readonly database: DatabaseService,
    private readonly audit: AuditService,
    private readonly stops: StopsService,
    private readonly bcv: BcvRatesService,
  ) {}

  /** Today's bolívares per US$, or null without a recent rate. */
  async vesPerUsd(): Promise<string | null> {
    return (await this.bcv.current())?.unitsPerUsd ?? null;
  }

  /** The official fare (US$) of a stretch per vehicle type, in either direction. */
  async amountsFor(a: string, b: string): Promise<Map<TransportMode, string>> {
    const [first, second] = stretchKey(a, b);
    const rows = await this.database.db
      .select({ mode: officialFares.mode, amount: officialFares.amount })
      .from(officialFares)
      .where(and(eq(officialFares.stopAId, first), eq(officialFares.stopBId, second)));
    return new Map(rows.map((r) => [r.mode, r.amount]));
  }

  /** What a route charges against the official fares of its stretches (for the company's view). */
  async forRoute(
    mode: TransportMode,
    fares: { fromStopId: string; toStopId: string; amount: string; currency: Currency }[],
  ): Promise<RouteOfficialFare[]> {
    if (!fares.length) return [];
    const stopIds = [...new Set(fares.flatMap((f) => [f.fromStopId, f.toStopId]))];
    const rows = await this.database.db
      .select()
      .from(officialFares)
      .where(
        and(
          eq(officialFares.mode, mode),
          inArray(officialFares.stopAId, stopIds),
          inArray(officialFares.stopBId, stopIds),
        ),
      );
    if (!rows.length) return [];
    const rate = await this.vesPerUsd();
    return fares.flatMap((fare) => {
      const [a, b] = stretchKey(fare.fromStopId, fare.toStopId);
      const official = rows.find((r) => r.stopAId === a && r.stopBId === b);
      if (!official) return [];
      return [
        {
          fromStopId: fare.fromStopId,
          toStopId: fare.toStopId,
          amount: official.amount,
          above: aboveOfficial(fareInUsd(fare.amount, fare.currency, rate), official.amount),
        },
      ];
    });
  }

  async list(): Promise<OfficialFare[]> {
    const rows = await this.database.db
      .select()
      .from(officialFares)
      .orderBy(asc(officialFares.createdAt));
    return this.view(rows);
  }

  async set(
    input: SetOfficialFareRequest,
    actor: Authenticated,
    meta: RequestMeta,
  ): Promise<OfficialFare> {
    const [a, b] = input.stopIds;
    if (a === b) {
      throw new ApiException(
        'VALIDATION_FAILED',
        'Choose two different stops',
        HttpStatus.BAD_REQUEST,
      );
    }
    if (!(Number(input.amount) > 0)) {
      throw new ApiException(
        'VALIDATION_FAILED',
        'The official fare must be more than zero',
        HttpStatus.BAD_REQUEST,
      );
    }
    await this.stops.assertServed([a, b]);
    const [first, second] = stretchKey(a, b);
    const values = {
      amount: input.amount,
      note: input.note?.trim() || null,
      updatedByUserId: actor.user.id,
      updatedAt: new Date(),
    };
    const [previous] = await this.database.db
      .select()
      .from(officialFares)
      .where(
        and(
          eq(officialFares.stopAId, first),
          eq(officialFares.stopBId, second),
          eq(officialFares.mode, input.mode),
        ),
      );
    const [row] = await this.database.db
      .insert(officialFares)
      .values({ stopAId: first, stopBId: second, mode: input.mode, ...values })
      .onConflictDoUpdate({
        target: [officialFares.stopAId, officialFares.stopBId, officialFares.mode],
        set: values,
      })
      .returning();
    await recordChanges(this.database.db, {
      entity: 'official_fare',
      userId: actor.user.id,
      changes: [
        {
          key: `${first}|${second}|${input.mode}`,
          label: await this.stretchLabel(first, second, input.mode),
          from: previous ? { amount: previous.amount, note: previous.note } : null,
          to: { amount: row!.amount, note: row!.note },
        },
      ],
    });
    await this.audit.record({
      action: 'official_fare.set',
      actorUserId: actor.user.id,
      targetType: 'official_fare',
      targetId: row!.id,
      ip: meta.ip,
      metadata: { mode: input.mode, amount: input.amount },
    });
    return (await this.view([row!]))[0]!;
  }

  async remove(id: string, actor: Authenticated, meta: RequestMeta): Promise<void> {
    const [row] = await this.database.db
      .delete(officialFares)
      .where(eq(officialFares.id, id))
      .returning();
    if (!row) throw notFound();
    await recordChanges(this.database.db, {
      entity: 'official_fare',
      userId: actor.user.id,
      changes: [
        {
          key: `${row.stopAId}|${row.stopBId}|${row.mode}`,
          label: await this.stretchLabel(row.stopAId, row.stopBId, row.mode),
          from: { amount: row.amount, note: row.note },
          to: null,
        },
      ],
    });
    await this.audit.record({
      action: 'official_fare.removed',
      actorUserId: actor.user.id,
      targetType: 'official_fare',
      targetId: id,
      ip: meta.ip,
    });
  }

  private async stretchLabel(a: string, b: string, mode: string): Promise<string> {
    const names = await this.stops.summaries([a, b]);
    return `${names.get(a)?.name ?? '?'} – ${names.get(b)?.name ?? '?'} (${mode})`;
  }

  /** Active routes whose fare for an official stretch is above it, for platform staff. */
  async above(): Promise<OfficialFareViolation[]> {
    const official = await this.database.db.select().from(officialFares);
    if (!official.length) return [];
    const rate = await this.vesPerUsd();
    const rows = await this.database.db
      .select({
        route: { id: routes.id, name: routes.name, mode: routes.mode },
        organization: {
          id: organizations.id,
          legalName: organizations.legalName,
          tradeName: organizations.tradeName,
        },
        fare: routeFares,
      })
      .from(routeFares)
      .innerJoin(routes, eq(routes.id, routeFares.routeId))
      .innerJoin(organizations, eq(organizations.id, routes.organizationId))
      .where(
        and(
          eq(routes.status, 'active'),
          or(
            ...official.map((o) =>
              and(
                eq(routes.mode, o.mode),
                or(
                  and(eq(routeFares.fromStopId, o.stopAId), eq(routeFares.toStopId, o.stopBId)),
                  and(eq(routeFares.fromStopId, o.stopBId), eq(routeFares.toStopId, o.stopAId)),
                ),
              ),
            ),
          ),
        ),
      );
    const summaries = await this.stops.summaries(
      rows.flatMap((r) => [r.fare.fromStopId, r.fare.toStopId]),
    );
    return rows.flatMap((r) => {
      const [a, b] = stretchKey(r.fare.fromStopId, r.fare.toStopId);
      const match = official.find(
        (o) => o.stopAId === a && o.stopBId === b && o.mode === r.route.mode,
      );
      if (!match) return [];
      const fareUsd = fareInUsd(r.fare.amount, r.fare.currency, rate);
      if (!aboveOfficial(fareUsd, match.amount)) return [];
      return [
        {
          organization: {
            id: r.organization.id,
            name: r.organization.tradeName ?? r.organization.legalName,
          },
          route: { id: r.route.id, name: r.route.name },
          from: summaries.get(r.fare.fromStopId)!,
          to: summaries.get(r.fare.toStopId)!,
          fare: { amount: r.fare.amount, currency: r.fare.currency },
          fareUsd,
          officialAmount: match.amount,
        },
      ];
    });
  }

  private async view(rows: OfficialFareRow[]): Promise<OfficialFare[]> {
    const summaries = await this.stops.summaries(rows.flatMap((r) => [r.stopAId, r.stopBId]));
    return rows.map((r) => ({
      id: r.id,
      stops: [summaries.get(r.stopAId)!, summaries.get(r.stopBId)!],
      mode: r.mode,
      amount: r.amount,
      note: r.note,
      updatedAt: r.updatedAt.toISOString(),
    }));
  }
}
