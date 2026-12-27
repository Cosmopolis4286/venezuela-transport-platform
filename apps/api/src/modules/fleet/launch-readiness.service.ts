import { Injectable } from '@nestjs/common';
import {
  DRIVER_ONLINE_TIMEOUT_MINUTES,
  rolesWith,
  type LaunchCheck,
  type LaunchCheckStatus,
  type LaunchReadiness,
  type LaunchStretch,
  type LaunchStretchProblem,
} from '@vtp/shared-types';
import {
  and,
  count,
  countDistinct,
  desc,
  eq,
  gte,
  inArray,
  isNotNull,
  isNull,
  sql,
} from 'drizzle-orm';
import { AppConfigService } from '../../config/app-config.service.js';
import { DatabaseService } from '../../database/database.service.js';
import { bcvRates, fiscalSettings } from '../fiscal/fiscal.schema.js';
import { operatingZones, officialFares, stops } from '../network/network.schema.js';
import { memberships, organizations } from '../organizations/organizations.schema.js';
import { paymentAccounts } from '../payments/payments.schema.js';
import { platformSettings } from '../settlements/settlements.schema.js';
import { driverPresence, onDemandFares } from '../taxi/taxi.schema.js';
import { RcvGapsService } from './rcv-gaps.service.js';

const LINE_TYPES = ['taxi_line', 'moto_line'] as const;
/** A BCV rate older than this many days means the daily job is not working. */
const RATE_MAX_AGE_DAYS = 4;

const flag = (ok: boolean, otherwise: LaunchCheckStatus = 'fail'): LaunchCheckStatus =>
  ok ? 'ok' : otherwise;

/**
 * What staff must have in place before opening cars and motorcycles on a suburban zone: the
 * server's delivery settings (e-mail, push, payments) and the data loaded in the admin (zone,
 * stops, fares, lines, RCV policies, drivers, receiving accounts, fiscal data, commission).
 * Read-only; it never exposes a value, only whether it is there.
 */
@Injectable()
export class LaunchReadinessService {
  constructor(
    private readonly database: DatabaseService,
    private readonly config: AppConfigService,
    private readonly rcvGaps: RcvGapsService,
  ) {}

  async check(): Promise<LaunchReadiness> {
    const { db } = this.database;
    const server = this.serverChecks();

    const [zone] = await db
      .select({ id: operatingZones.id, name: operatingZones.name, center: operatingZones.center })
      .from(operatingZones)
      .where(eq(operatingZones.status, 'active'))
      .orderBy(operatingZones.name)
      .limit(1);

    const zoneStops = zone
      ? await db
          .select({ total: count() })
          .from(stops)
          .where(and(eq(stops.zoneId, zone.id), eq(stops.active, true), isNotNull(stops.location)))
      : [{ total: 0 }];
    const zoneFares = zone
      ? await db
          .select({ total: count() })
          .from(onDemandFares)
          .where(eq(onDemandFares.zoneId, zone.id))
      : [{ total: 0 }];
    const [official] = await db.select({ total: count() }).from(officialFares);

    const lines = await db
      .select({ total: count() })
      .from(organizations)
      .where(and(eq(organizations.status, 'active'), inArray(organizations.type, LINE_TYPES)));
    const [drivers] = await db
      .select({ total: countDistinct(memberships.userId) })
      .from(memberships)
      .innerJoin(organizations, eq(organizations.id, memberships.organizationId))
      .where(
        and(
          eq(memberships.role, 'driver'),
          eq(organizations.status, 'active'),
          inArray(organizations.type, LINE_TYPES),
        ),
      );
    const gaps = await this.rcvGaps.list();

    const [accounts] = await db
      .select({ total: count() })
      .from(paymentAccounts)
      .where(and(isNull(paymentAccounts.organizationId), eq(paymentAccounts.active, true)));
    const [fiscal] = await db.select({ total: count() }).from(fiscalSettings);
    const oldest = new Date(Date.now() - RATE_MAX_AGE_DAYS * 24 * 3600_000)
      .toISOString()
      .slice(0, 10);
    const [rate] = await db
      .select({ date: bcvRates.date })
      .from(bcvRates)
      .where(gte(bcvRates.date, oldest))
      .orderBy(desc(bcvRates.date))
      .limit(1);
    const [settings] = await db
      .select({ independent: platformSettings.independentCommissionRate })
      .from(platformSettings)
      .where(sql`true`)
      .limit(1);

    const [loose] = await db
      .select({ total: count() })
      .from(stops)
      .where(and(isNull(stops.zoneId), eq(stops.active, true), isNotNull(stops.location)));

    const n = (rows: { total: number } | { total: number }[] | undefined) =>
      Number((Array.isArray(rows) ? rows[0] : rows)?.total ?? 0);
    const checks: LaunchCheck[] = [
      ...server,
      { id: 'zone-active', group: 'network', status: flag(!!zone), count: zone ? 1 : 0 },
      {
        id: 'zone-center',
        group: 'network',
        status: flag(!!zone?.center, zone ? 'warn' : 'fail'),
        count: null,
      },
      {
        id: 'stops',
        group: 'network',
        status: flag(n(zoneStops) >= 2),
        count: n(zoneStops),
      },
      {
        id: 'fares',
        group: 'network',
        status: flag(n(zoneFares) > 0),
        count: n(zoneFares),
      },
      // Stops outside every zone cannot be used for taxi or moto by stretch (a ride needs both
      // stops in one active zone); the usual cause of «why can't I ask El Triunfo – Tucupita».
      {
        id: 'stops-without-zone',
        group: 'network',
        status: flag(n(loose) === 0, 'warn'),
        count: n(loose),
      },
      {
        id: 'official-fares',
        group: 'network',
        status: flag(n(official) > 0, 'warn'),
        count: n(official),
      },
      { id: 'lines', group: 'lines', status: flag(n(lines) > 0), count: n(lines) },
      {
        id: 'drivers',
        group: 'lines',
        status: flag(Number(drivers?.total ?? 0) > 0),
        count: Number(drivers?.total ?? 0),
      },
      {
        id: 'rcv',
        group: 'lines',
        status: flag(gaps.length === 0),
        count: gaps.length,
      },
      {
        id: 'payment-accounts',
        group: 'money',
        status: flag(n(accounts) > 0),
        count: n(accounts),
      },
      { id: 'fiscal', group: 'money', status: flag(n(fiscal) > 0, 'warn'), count: null },
      { id: 'bcv-rate', group: 'money', status: flag(!!rate, 'warn'), count: null },
      {
        id: 'independent-commission',
        group: 'money',
        status: flag(Number(settings?.independent ?? 0) > 0, 'warn'),
        count: null,
      },
    ];
    return {
      checks,
      stretches: await this.stretches(),
      zone: zone ? { id: zone.id, name: zone.name } : null,
    };
  }

  /**
   * Every stretch a line has a fare for, and why it could not take a request right now: the zone
   * is paused, a stop is switched off, no active line rides it, or nobody is connected.
   */
  private async stretches(): Promise<LaunchStretch[]> {
    const { db } = this.database;
    const fares = await db
      .select({
        a: onDemandFares.stopAId,
        b: onDemandFares.stopBId,
        mode: onDemandFares.mode,
        organizationId: onDemandFares.organizationId,
        zoneId: onDemandFares.zoneId,
      })
      .from(onDemandFares);
    if (!fares.length) return [];
    const stopIds = [...new Set(fares.flatMap((f) => [f.a, f.b]))];
    const [stopRows, zoneRows, orgRows, driverRows, onlineRows] = await Promise.all([
      db
        .select({ id: stops.id, name: stops.name, city: stops.city, active: stops.active })
        .from(stops)
        .where(inArray(stops.id, stopIds)),
      db
        .select({
          id: operatingZones.id,
          name: operatingZones.name,
          status: operatingZones.status,
          motorcyclesAllowed: operatingZones.motorcyclesAllowed,
          motorcycleMaxKm: operatingZones.motorcycleMaxKm,
        })
        .from(operatingZones),
      db
        .select({ id: organizations.id })
        .from(organizations)
        .where(and(eq(organizations.status, 'active'), inArray(organizations.type, LINE_TYPES))),
      db
        .select({ userId: memberships.userId, organizationId: memberships.organizationId })
        .from(memberships)
        .where(inArray(memberships.role, rolesWith('trips.drive'))),
      db
        .select({ userId: driverPresence.userId })
        .from(driverPresence)
        .where(
          sql`${driverPresence.onlineSince} is not null and ${driverPresence.lastSeenAt} > now() - make_interval(mins => ${DRIVER_ONLINE_TIMEOUT_MINUTES})`,
        ),
    ]);
    const stop = new Map(stopRows.map((r) => [r.id, r]));
    const zone = new Map(zoneRows.map((r) => [r.id, r]));
    const active = new Set(orgRows.map((r) => r.id));
    const online = new Set(onlineRows.map((r) => r.userId));
    const groups = new Map<string, typeof fares>();
    for (const fare of fares) {
      const key = `${fare.a}:${fare.b}:${fare.mode}`;
      groups.set(key, [...(groups.get(key) ?? []), fare]);
    }
    const rows: LaunchStretch[] = [];
    for (const group of groups.values()) {
      const first = group[0]!;
      if (first.mode !== 'car' && first.mode !== 'motorcycle') continue;
      const from = stop.get(first.a);
      const to = stop.get(first.b);
      if (!from || !to) continue;
      const lineIds = new Set(group.map((f) => f.organizationId).filter((id) => active.has(id)));
      const drivers = new Set(
        driverRows.filter((d) => lineIds.has(d.organizationId)).map((d) => d.userId),
      );
      const zoneRow = zone.get(first.zoneId);
      const driversOnline = [...drivers].filter((id) => online.has(id)).length;
      const problems: LaunchStretchProblem[] = [];
      if (zoneRow?.status !== 'active') problems.push('zone_inactive');
      if (!from.active || !to.active) problems.push('stop_inactive');
      // A motorcycle fare the zone no longer lets it ride (switched off, or the stretch is longer
      // than the zone's limit): passengers do not see it.
      if (first.mode === 'motorcycle' && zoneRow) {
        let tooLong = false;
        if (zoneRow.motorcycleMaxKm !== null) {
          const result = await db.execute(sql`
            select ST_Distance(x.location::geography, y.location::geography) / 1000 as km
            from stops x, stops y where x.id = ${first.a} and y.id = ${first.b}
              and x.location is not null and y.location is not null`);
          const km = Number((result.rows[0] as { km?: string | number } | undefined)?.km);
          tooLong = Number.isFinite(km) && km > zoneRow.motorcycleMaxKm;
        }
        if (!zoneRow.motorcyclesAllowed || tooLong) problems.push('motorcycle_limit');
      }
      if (lineIds.size === 0 || drivers.size === 0) problems.push('no_line');
      else if (driversOnline === 0) problems.push('nobody_online');
      rows.push({
        fromName: from.name,
        fromCity: from.city,
        toName: to.name,
        toCity: to.city,
        mode: first.mode,
        zoneName: zoneRow?.name ?? null,
        lines: lineIds.size,
        driversOnline,
        problems,
      });
    }
    return rows.sort(
      (x, y) =>
        y.problems.length - x.problems.length ||
        x.fromCity.localeCompare(y.fromCity, 'es') ||
        x.toCity.localeCompare(y.toCity, 'es'),
    );
  }

  private serverChecks(): LaunchCheck[] {
    const get = this.config.get.bind(this.config);
    const check = (id: string, status: LaunchCheckStatus): LaunchCheck => ({
      id,
      group: 'server',
      status,
      count: null,
    });
    return [
      check('mail', flag(get('MAIL_DELIVERY') === 'smtp')),
      check('push', flag(get('PUSH_DELIVERY') === 'expo')),
      check('alert-email', flag(!!get('ALERT_EMAIL'), 'warn')),
      check('support-whatsapp', flag(!!get('SUPPORT_WHATSAPP'), 'warn')),
      check('public-web-url', flag(!!get('PUBLIC_WEB_URL'), 'warn')),
      check('payment-provider', flag(get('PAYMENT_PROVIDER') === 'manual')),
      check('payout-provider', flag(get('PAYOUT_PROVIDER') === 'manual', 'warn')),
      check('rate-limit-store', flag(!!get('REDIS_URL'), 'warn')),
    ];
  }
}
