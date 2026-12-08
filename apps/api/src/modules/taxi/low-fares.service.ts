import { Injectable } from '@nestjs/common';
import {
  DEFAULT_LOW_FARE_SETTINGS,
  type LowFareRide,
  type LowFareSettings,
} from '@vtp/shared-types';
import { and, desc, eq, gt, inArray, isNotNull } from 'drizzle-orm';
import { DatabaseService } from '../../database/database.service.js';
import { AuditService } from '../audit/audit.service.js';
import type { Authenticated, RequestMeta } from '../identity/sessions.service.js';
import { users } from '../identity/identity.schema.js';
import { stops } from '../network/network.schema.js';
import { organizations } from '../organizations/organizations.schema.js';
import { platformSettings } from '../settlements/settlements.schema.js';
import { lowFares } from './low-fares.js';
import { taxiRides } from './taxi.schema.js';

const MAX_RIDES = 5000;
const MAX_ROWS = 100;
const DAY_MS = 86_400_000;

/** Finished terminal rides quoted far below the usual fare of their terminal (ADR-079). */
@Injectable()
export class LowFaresService {
  constructor(
    private readonly database: DatabaseService,
    private readonly audit: AuditService,
  ) {}

  async settings(): Promise<LowFareSettings> {
    const [row] = await this.database.db
      .select({
        ratioPercent: platformSettings.lowFareRatioPercent,
        minRides: platformSettings.lowFareMinRides,
        windowDays: platformSettings.lowFareWindowDays,
      })
      .from(platformSettings);
    return row ?? DEFAULT_LOW_FARE_SETTINGS;
  }

  async saveSettings(
    staff: Authenticated,
    input: LowFareSettings,
    meta: RequestMeta,
  ): Promise<LowFareSettings> {
    const before = await this.settings();
    await this.database.db.transaction(async (tx) => {
      await tx
        .update(platformSettings)
        .set({
          lowFareRatioPercent: input.ratioPercent,
          lowFareMinRides: input.minRides,
          lowFareWindowDays: input.windowDays,
          updatedByUserId: staff.user.id,
          updatedAt: new Date(),
        })
        .where(eq(platformSettings.id, 1));
      await this.audit.record({
        action: 'low_fares.settings_changed',
        actorUserId: staff.user.id,
        targetType: 'platform_settings',
        targetId: '1',
        ip: meta.ip,
        metadata: { before, after: input },
      });
    });
    return input;
  }

  async list(now = new Date()): Promise<LowFareRide[]> {
    const db = this.database.db;
    const settings = await this.settings();
    const rows = await db
      .select({
        rideId: taxiRides.id,
        terminalStopId: taxiRides.terminalStopId,
        currency: taxiRides.fareCurrency,
        amount: taxiRides.fareAmount,
        driverUserId: taxiRides.driverUserId,
        organizationId: taxiRides.organizationId,
        completedAt: taxiRides.completedAt,
      })
      .from(taxiRides)
      .where(
        and(
          eq(taxiRides.kind, 'terminal'),
          eq(taxiRides.status, 'completed'),
          isNotNull(taxiRides.fareAmount),
          isNotNull(taxiRides.driverUserId),
          gt(taxiRides.completedAt, new Date(now.getTime() - settings.windowDays * DAY_MS)),
        ),
      )
      .orderBy(desc(taxiRides.completedAt))
      .limit(MAX_RIDES);
    const byRide = new Map(rows.map((r) => [r.rideId, r]));
    const flagged = lowFares(
      rows.map((r) => ({
        rideId: r.rideId,
        terminalStopId: r.terminalStopId!,
        currency: r.currency!,
        amount: Number(r.amount),
        driverUserId: r.driverUserId!,
        completedAt: r.completedAt!,
      })),
      settings,
    );
    if (!flagged.length) return [];
    const perDriver = new Map<string, number>();
    for (const f of flagged) {
      perDriver.set(f.driverUserId, (perDriver.get(f.driverUserId) ?? 0) + 1);
    }
    const shown = flagged.slice(0, MAX_ROWS);
    const [people, lines, places] = await Promise.all([
      db
        .select({ id: users.id, firstName: users.firstName, lastName: users.lastName })
        .from(users)
        .where(inArray(users.id, [...new Set(shown.map((f) => f.driverUserId))])),
      db
        .select({
          id: organizations.id,
          legalName: organizations.legalName,
          tradeName: organizations.tradeName,
        })
        .from(organizations)
        .where(
          inArray(organizations.id, [
            ...new Set(shown.flatMap((f) => byRide.get(f.rideId)?.organizationId ?? [])),
          ]),
        ),
      db
        .select({ id: stops.id, name: stops.name })
        .from(stops)
        .where(inArray(stops.id, [...new Set(shown.map((f) => f.terminalStopId))])),
    ]);
    const name = new Map(
      people.map((p) => [p.id, [p.firstName, p.lastName].filter(Boolean).join(' ') || null]),
    );
    const line = new Map(lines.map((l) => [l.id, l.tradeName ?? l.legalName]));
    const place = new Map(places.map((p) => [p.id, p.name]));
    return shown.map((f) => ({
      rideId: f.rideId,
      completedAt: f.completedAt.toISOString(),
      terminal: place.get(f.terminalStopId) ?? null,
      line: line.get(byRide.get(f.rideId)?.organizationId ?? '') ?? null,
      driver: { userId: f.driverUserId, name: name.get(f.driverUserId) ?? null },
      fare: { amount: f.amount.toFixed(2), currency: f.currency },
      median: { amount: f.median.toFixed(2), rides: f.rides },
      driverFlagged: perDriver.get(f.driverUserId) ?? 0,
    }));
  }
}
