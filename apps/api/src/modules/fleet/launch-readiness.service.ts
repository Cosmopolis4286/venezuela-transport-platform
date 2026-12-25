import { Injectable } from '@nestjs/common';
import { type LaunchCheck, type LaunchCheckStatus, type LaunchReadiness } from '@vtp/shared-types';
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
import { onDemandFares } from '../taxi/taxi.schema.js';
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
    return { checks, zone: zone ? { id: zone.id, name: zone.name } : null };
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
