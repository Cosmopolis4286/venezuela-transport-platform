import { Injectable } from '@nestjs/common';
import type {
  CatalogCompany,
  CatalogDestination,
  CatalogRoute,
  CatalogTerminal,
} from '@vtp/shared-types';
import { and, asc, count, countDistinct, eq, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { DatabaseService } from '../../database/database.service.js';
import { routeStops, routes, stops } from '../network/network.schema.js';
import { organizations } from '../organizations/organizations.schema.js';

/** Public lists behind the website's Rutas, Destinos, Empresas and Terminales pages (ADR-115). */
@Injectable()
export class CatalogService {
  constructor(private readonly database: DatabaseService) {}

  /** Active interurban routes of active companies, with their first and last stop. */
  async routes(): Promise<CatalogRoute[]> {
    const db = this.database.db;
    const first = alias(routeStops, 'first_stop');
    const last = alias(routeStops, 'last_stop');
    const origin = alias(stops, 'origin');
    const destination = alias(stops, 'destination');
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
          eq(organizations.status, 'active'),
        ),
      )
      .orderBy(asc(origin.city), asc(destination.city), asc(routes.name))
      .limit(500);
    return rows;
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
      .where(and(eq(stops.active, true), eq(stops.kind, 'terminal')))
      .groupBy(stops.city)
      .orderBy(asc(stops.city));
    return rows;
  }

  /** Active bus companies with at least one active route. */
  async companies(): Promise<CatalogCompany[]> {
    const db = this.database.db;
    return db
      .select({
        id: organizations.id,
        name: sql<string>`coalesce(${organizations.tradeName}, ${organizations.legalName})`,
        type: organizations.type,
        city: organizations.city,
        state: organizations.state,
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
        routes: countDistinct(routes.id),
      })
      .from(stops)
      .leftJoin(routeStops, eq(routeStops.stopId, stops.id))
      .leftJoin(routes, and(eq(routes.id, routeStops.routeId), eq(routes.status, 'active')))
      .where(and(eq(stops.active, true), eq(stops.kind, 'terminal')))
      .groupBy(stops.id)
      .orderBy(asc(stops.state), asc(stops.city), asc(stops.name));
  }
}
