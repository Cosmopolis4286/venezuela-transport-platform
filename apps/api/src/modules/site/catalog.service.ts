import { HttpStatus, Injectable } from '@nestjs/common';
import {
  LOCALES,
  type Locale,
  type AdminDestinationRow,
  type CatalogCompany,
  type CatalogHome,
  type CatalogCompanyDetail,
  type CatalogDestination,
  type CatalogDestinationDetail,
  type CatalogRoute,
  type CatalogRouteDetail,
  type CatalogTerminalDetail,
  type CatalogTerminal,
  type DestinationContent,
  httpsImageUrl,
  pickImage,
} from '@vtp/shared-types';
import { and, asc, count, countDistinct, eq, inArray, ne, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { ApiException } from '../../common/errors/api.exception.js';
import { DatabaseService } from '../../database/database.service.js';
import { AuditService } from '../audit/audit.service.js';
import { recordChanges } from '../history/history.js';
import type { Authenticated, RequestMeta } from '../identity/sessions.service.js';
import {
  routeFares,
  routeSchedules,
  routeStops,
  routes,
  stops,
} from '../network/network.schema.js';
import { organizations } from '../organizations/organizations.schema.js';
import { isRiverTransportEnabled } from '../network/river-transport.js';
import { serviceNoticeOf } from '../network/routes.service.js';
import { lineRatings, noRating } from '../reviews/ratings.js';
import { NO_HISTORY, reliabilityStats } from './reliability.js';
import { buildHome } from './catalog-home.js';
import { TtlCache } from '../../common/ttl-cache.js';
import { destinationProfiles } from './site.schema.js';

/** Public lists behind the website's Rutas, Destinos, Empresas and Terminales pages (ADR-116). */
@Injectable()
export class CatalogService {
  /**
   * The public lists and details are the same for everyone and change rarely, but every visit to
   * a catalog page reads them: a short memory cache spares the database. Staff edits clear it.
   */
  private readonly cache = new TtlCache<unknown>(30_000, 300);

  /** Answers `compute` from memory for a few seconds, keyed by `key`. */
  cached<T>(key: string, compute: () => Promise<T>): Promise<T> {
    return this.cache.get(key, compute) as Promise<T>;
  }

  constructor(
    private readonly database: DatabaseService,
    private readonly audit: AuditService,
  ) {}

  /** The landing page's data, built from the cached lists (no extra queries). */
  async home(): Promise<CatalogHome> {
    const [routes, destinations, companies, terminals] = await Promise.all([
      this.cached('routes', () => this.routes()),
      this.cached('destinations', () => this.destinations()),
      this.cached('companies', () => this.companies()),
      this.cached('terminals', () => this.terminals()),
    ]);
    return buildHome(routes, destinations, companies, terminals);
  }

  /** Active interurban routes of active companies, with their first and last stop. */
  async routes(filter?: { routeId?: string; organizationId?: string }): Promise<CatalogRoute[]> {
    const db = this.database.db;
    const first = alias(routeStops, 'first_stop');
    const last = alias(routeStops, 'last_stop');
    const origin = alias(stops, 'origin');
    const destination = alias(stops, 'destination');
    const boats = await isRiverTransportEnabled(db);
    const lastSeq = sql<number>`(select max(${routeStops.sequence}) from ${routeStops} where ${routeStops.routeId} = ${routes.id})`;
    const rows = await db
      .select({
        id: routes.id,
        name: routes.name,
        mode: routes.mode,
        organizationId: organizations.id,
        organizationName: sql<string>`coalesce(${organizations.tradeName}, ${organizations.legalName})`,
        originId: origin.id,
        originCity: origin.city,
        destinationId: destination.id,
        destinationCity: destination.city,
        stops: sql<number>`(select count(*)::int from ${routeStops} where ${routeStops.routeId} = ${routes.id})`,
        serviceNoticeReason: routes.serviceNoticeReason,
        serviceNoticeAt: routes.serviceNoticeAt,
        fareAmount: sql<string | null>`(select ${routeFares.amount} from ${routeFares}
          where ${routeFares.routeId} = ${routes.id} and ${routeFares.fromStopId} = ${origin.id}
          and ${routeFares.toStopId} = ${destination.id})`,
        fareCurrency: sql<string | null>`(select ${routeFares.currency} from ${routeFares}
          where ${routeFares.routeId} = ${routes.id} and ${routeFares.fromStopId} = ${origin.id}
          and ${routeFares.toStopId} = ${destination.id})`,
        durationMinutes: sql<number | null>`(select nullif(max(${routeStops.minutesFromOrigin}), 0)
          from ${routeStops} where ${routeStops.routeId} = ${routes.id})`,
        scheduleCount: sql<number>`(select count(*)::int from ${routeSchedules}
          where ${routeSchedules.routeId} = ${routes.id} and ${routeSchedules.active}
          and (${routeSchedules.validUntil} is null or ${routeSchedules.validUntil} >= current_date))`,
        firstTime: sql<
          string | null
        >`(select to_char(min(${routeSchedules.departureTime}), 'HH24:MI')
          from ${routeSchedules} where ${routeSchedules.routeId} = ${routes.id}
          and ${routeSchedules.active}
          and (${routeSchedules.validUntil} is null or ${routeSchedules.validUntil} >= current_date))`,
        lastTime: sql<
          string | null
        >`(select to_char(max(${routeSchedules.departureTime}), 'HH24:MI')
          from ${routeSchedules} where ${routeSchedules.routeId} = ${routes.id}
          and ${routeSchedules.active}
          and (${routeSchedules.validUntil} is null or ${routeSchedules.validUntil} >= current_date))`,
      })
      .from(routes)
      .innerJoin(organizations, eq(organizations.id, routes.organizationId))
      .innerJoin(first, and(eq(first.routeId, routes.id), eq(first.sequence, 0)))
      .innerJoin(last, and(eq(last.routeId, routes.id), sql`${last.sequence} = ${lastSeq}`))
      .innerJoin(origin, eq(origin.id, first.stopId))
      .innerJoin(destination, eq(destination.id, last.stopId))
      .where(
        and(
          eq(routes.status, 'active'),
          eq(routes.scope, 'interurban'),
          boats ? undefined : ne(routes.mode, 'boat'),
          eq(organizations.status, 'active'),
          filter?.routeId ? eq(routes.id, filter.routeId) : undefined,
          filter?.organizationId ? eq(routes.organizationId, filter.organizationId) : undefined,
        ),
      )
      .orderBy(asc(origin.city), asc(destination.city), asc(routes.name))
      .limit(500);
    const { byRoute } = await reliabilityStats(this.database);
    return rows.map(
      ({ serviceNoticeReason, serviceNoticeAt, fareAmount, fareCurrency, ...route }) => ({
        ...route,
        serviceNotice: serviceNoticeOf({ serviceNoticeReason, serviceNoticeAt }),
        fare: fareAmount && fareCurrency ? { amount: fareAmount, currency: fareCurrency } : null,
        reliability: byRoute.get(route.id) ?? NO_HISTORY,
      }),
    );
  }

  /** Cities with an active terminal, and how many routes arrive there. */
  async destinations(): Promise<CatalogDestination[]> {
    const db = this.database.db;
    const rows = await db
      .select({
        city: stops.city,
        state: sql<string>`min(${stops.state})`,
        terminals: count(),
        stopId: sql<string>`(array_agg(${stops.id} order by ${stops.name}))[1]`,
        routesIn: countDistinct(routes.id),
      })
      .from(stops)
      .leftJoin(routeStops, eq(routeStops.stopId, stops.id))
      .leftJoin(
        routes,
        and(
          eq(routes.id, routeStops.routeId),
          eq(routes.status, 'active'),
          eq(routes.scope, 'interurban'),
        ),
      )
      .where(and(eq(stops.active, true), inArray(stops.kind, ['terminal', 'dock'])))
      .groupBy(stops.city)
      .orderBy(asc(stops.city));
    const profiles = await db
      .select({ city: destinationProfiles.city, content: destinationProfiles.content })
      .from(destinationProfiles);
    const images = new Map(
      profiles.map((row) => [row.city, pickImage(row.content as DestinationContent, 'es')]),
    );
    const summaries = new Map(
      profiles.map((row) => {
        const content = row.content as DestinationContent;
        const texts: Partial<Record<Locale, string>> = {};
        for (const locale of LOCALES) {
          const summary = content[locale]?.summary?.trim();
          if (summary) texts[locale] = summary;
        }
        return [row.city, texts] as const;
      }),
    );
    const catalog = await this.routes();
    return rows.map((row) => {
      const arriving = catalog.filter((route) => route.destinationCity === row.city);
      const touching = catalog.filter(
        (route) => route.destinationCity === row.city || route.originCity === row.city,
      );
      const cheapest = arriving
        .filter((route) => route.fare)
        .sort((a, b) => Number(a.fare!.amount) - Number(b.fare!.amount))[0];
      return {
        ...row,
        image: images.get(row.city) ?? null,
        routesOut: catalog.filter((route) => route.originCity === row.city).length,
        companies: new Set(touching.map((route) => route.organizationId)).size,
        cheapestFare: cheapest?.fare ?? null,
        summaries: summaries.get(row.city) ?? {},
      };
    });
  }

  /** Active bus companies with at least one active route. */
  async companies(): Promise<CatalogCompany[]> {
    const db = this.database.db;
    const rows = await db
      .select({
        id: organizations.id,
        name: sql<string>`coalesce(${organizations.tradeName}, ${organizations.legalName})`,
        type: organizations.type,
        city: organizations.city,
        state: organizations.state,
        hasLogo: sql<boolean>`${organizations.brandLogoKey} is not null`,
        routes: count(routes.id),
      })
      .from(organizations)
      .innerJoin(
        routes,
        and(
          eq(routes.organizationId, organizations.id),
          eq(routes.status, 'active'),
          eq(routes.scope, 'interurban'),
        ),
      )
      .where(and(eq(organizations.status, 'active'), eq(organizations.type, 'bus_company')))
      .groupBy(organizations.id)
      .orderBy(asc(sql`coalesce(${organizations.tradeName}, ${organizations.legalName})`));
    const [{ byOrganization }, ratings, catalog] = await Promise.all([
      reliabilityStats(this.database),
      lineRatings(
        db,
        rows.map((row) => row.id),
      ),
      this.routes(),
    ]);
    return rows.map(({ hasLogo, ...row }) => {
      const own = catalog.filter((route) => route.organizationId === row.id);
      const priced = own
        .filter((route) => route.fare)
        .sort((a, b) => Number(a.fare!.amount) - Number(b.fare!.amount))[0];
      return {
        ...row,
        reliability: byOrganization.get(row.id) ?? NO_HISTORY,
        logoUrl: hasLogo ? `/api/v1/organizations/${row.id}/brand-logo/file` : null,
        rating: ratings.get(row.id) ?? noRating(),
        cities: [...new Set(own.flatMap((r) => [r.originCity, r.destinationCity]))].sort((a, b) =>
          a.localeCompare(b),
        ),
        cheapestFare: priced?.fare ?? null,
        scheduleCount: own.reduce((sum, route) => sum + route.scheduleCount, 0),
      };
    });
  }

  /** Active terminals, with how many active routes stop at each. */
  async terminals(): Promise<CatalogTerminal[]> {
    const db = this.database.db;
    return db
      .select({
        id: stops.id,
        name: stops.name,
        city: stops.city,
        state: stops.state,
        address: stops.address,
        kind: stops.kind,
        latitude: sql<number | null>`ST_Y(${stops.location})`,
        longitude: sql<number | null>`ST_X(${stops.location})`,
        routes: countDistinct(routes.id),
        companies: countDistinct(routes.organizationId),
      })
      .from(stops)
      .leftJoin(routeStops, eq(routeStops.stopId, stops.id))
      .leftJoin(
        routes,
        and(
          eq(routes.id, routeStops.routeId),
          eq(routes.status, 'active'),
          eq(routes.scope, 'interurban'),
        ),
      )
      .where(and(eq(stops.active, true), inArray(stops.kind, ['terminal', 'dock'])))
      .groupBy(stops.id)
      .orderBy(asc(stops.state), asc(stops.city), asc(stops.name));
  }

  /** One terminal: its routes with fare, times and punctuality, and the other terminals of its city. */
  async terminalDetail(stopId: string): Promise<CatalogTerminalDetail> {
    const all = await this.terminals();
    const terminal = all.find((item) => item.id === stopId);
    if (!terminal) throw this.notFound('Terminal');
    const through = await this.database.db
      .selectDistinct({ routeId: routeStops.routeId })
      .from(routeStops)
      .where(eq(routeStops.stopId, stopId));
    const ids = new Set(through.map((row) => row.routeId));
    const sameCity = all.filter((item) => item.city === terminal.city);
    return {
      ...terminal,
      routeList: (await this.routes()).filter((route) => ids.has(route.id)),
      sameCity: sameCity.filter((item) => item.id !== stopId),
      cityStopId: sameCity[0]!.id,
    };
  }

  private notFound(what: string): ApiException {
    return new ApiException('NOT_FOUND', `${what} not found`, HttpStatus.NOT_FOUND);
  }

  /** One public route: its stops in order, its weekly times and the end to end fare. */
  async routeDetail(routeId: string): Promise<CatalogRouteDetail> {
    const db = this.database.db;
    const [route] = await this.routes({ routeId });
    if (!route) throw this.notFound('Route');
    const stopRows = await db
      .select({
        id: stops.id,
        name: stops.name,
        city: stops.city,
        minutesFromOrigin: routeStops.minutesFromOrigin,
      })
      .from(routeStops)
      .innerJoin(stops, eq(stops.id, routeStops.stopId))
      .where(eq(routeStops.routeId, routeId))
      .orderBy(asc(routeStops.sequence));
    const schedules = await db
      .select({
        time: routeSchedules.departureTime,
        days: routeSchedules.daysOfWeek,
        serviceClass: routeSchedules.serviceClass,
      })
      .from(routeSchedules)
      .where(
        and(
          eq(routeSchedules.routeId, routeId),
          sql`(${routeSchedules.validUntil} is null or ${routeSchedules.validUntil} >= current_date)`,
        ),
      )
      .orderBy(asc(routeSchedules.departureTime))
      .limit(40);
    return {
      ...route,
      stopList: stopRows,
      schedules,
    };
  }

  async companyDetail(organizationId: string): Promise<CatalogCompanyDetail> {
    const company = (await this.companies()).find((item) => item.id === organizationId);
    if (!company) throw this.notFound('Company');
    return { ...company, routeList: await this.routes({ organizationId }) };
  }

  private async profile(city: string): Promise<DestinationContent> {
    const [row] = await this.database.db
      .select({ content: destinationProfiles.content })
      .from(destinationProfiles)
      .where(eq(destinationProfiles.city, city));
    return (row?.content ?? {}) as DestinationContent;
  }

  /** A city: its terminals, the routes that arrive and leave, and the text the platform wrote. */
  async destinationDetail(stopId: string): Promise<CatalogDestinationDetail> {
    const db = this.database.db;
    const [stop] = await db
      .select({ city: stops.city, state: stops.state })
      .from(stops)
      .where(
        and(
          eq(stops.id, stopId),
          eq(stops.active, true),
          inArray(stops.kind, ['terminal', 'dock']),
        ),
      );
    if (!stop) throw this.notFound('Destination');
    const [terminals, all, content] = await Promise.all([
      this.terminals().then((list) => list.filter((t) => t.city === stop.city)),
      this.routes(),
      this.profile(stop.city),
    ]);
    return {
      city: stop.city,
      state: stop.state,
      terminals,
      arriving: all.filter((route) => route.destinationCity === stop.city),
      departing: all.filter((route) => route.originCity === stop.city),
      content,
    };
  }

  async adminDestinations(): Promise<AdminDestinationRow[]> {
    const db = this.database.db;
    const [list, profiles] = await Promise.all([
      this.destinations(),
      db.select({ city: destinationProfiles.city }).from(destinationProfiles),
    ]);
    const have = new Set(profiles.map((row) => row.city));
    return list.map((item) => ({
      city: item.city,
      state: item.state,
      stopId: item.stopId,
      hasProfile: have.has(item.city),
    }));
  }

  async updateDestination(
    stopId: string,
    input: DestinationContent,
    auth: Authenticated,
    meta: RequestMeta,
  ): Promise<CatalogDestinationDetail> {
    const detail = await this.destinationDetail(stopId);
    const content: Record<string, { summary?: string; body?: string; image?: string }> = {};
    for (const locale of LOCALES) {
      const summary = input[locale]?.summary?.trim().slice(0, 300);
      const body = input[locale]?.body?.trim().slice(0, 4000);
      const image = httpsImageUrl(input[locale]?.image);
      if (summary || body || image)
        content[locale] = {
          ...(summary ? { summary } : {}),
          ...(body ? { body } : {}),
          ...(image ? { image } : {}),
        };
    }
    await this.database.db.transaction(async (tx) => {
      await tx
        .insert(destinationProfiles)
        .values({ city: detail.city, content })
        .onConflictDoUpdate({
          target: destinationProfiles.city,
          set: { content, updatedAt: new Date() },
        });
      await recordChanges(tx, {
        entity: 'destination_profile',
        userId: auth.user.id,
        changes: [{ key: detail.city, from: detail.content, to: content }],
      });
    });
    await this.audit.record({
      action: 'destination.updated',
      actorUserId: auth.user.id,
      targetType: 'destination',
      ip: meta.ip,
    });
    this.cache.clear();
    return this.destinationDetail(stopId);
  }
}
