import { Injectable, NotFoundException } from '@nestjs/common';
import { ROUTE_GEOMETRY_MAX_BYTES, type RouteGeometry } from '@vtp/shared-types';
import { and, eq } from 'drizzle-orm';
import { ApiException } from '../../common/errors/api.exception.js';
import { TtlCache } from '../../common/ttl-cache.js';
import { DatabaseService } from '../../database/database.service.js';
import { AuditService } from '../audit/audit.service.js';
import type { Authenticated, RequestMeta } from '../identity/sessions.service.js';
import type { OrganizationAccess } from '../organizations/organization-access.js';
import { organizations } from '../organizations/organizations.schema.js';
import {
  GeometryError,
  assertRouteTrack,
  parseRouteFile,
  simplifyTrack,
  trackLengthKm,
} from './route-geometry.js';
import { routeGeometries, routes } from './network.schema.js';

/** The public track of a route changes rarely and every map asks for it. */
const PUBLIC_CACHE_MS = 5 * 60_000;

/** The line a route follows on the map (ADR-301). */
@Injectable()
export class RouteGeometryService {
  private readonly cache = new TtlCache<RouteGeometry>(PUBLIC_CACHE_MS, 200);

  constructor(
    private readonly database: DatabaseService,
    private readonly audit: AuditService,
  ) {}

  /** Public: the track of a published route (empty when there is none). */
  async publicOf(routeId: string): Promise<RouteGeometry> {
    return this.cache.get(routeId, async () => {
      const [route] = await this.database.db
        .select({ id: routes.id })
        .from(routes)
        .innerJoin(organizations, eq(organizations.id, routes.organizationId))
        .where(
          and(
            eq(routes.id, routeId),
            eq(routes.status, 'active'),
            eq(organizations.status, 'active'),
          ),
        );
      if (!route) throw new NotFoundException('Route not found');
      return this.read(routeId);
    });
  }

  /** The track of one of the organization's routes, published or not. */
  async of(access: OrganizationAccess, routeId: string): Promise<RouteGeometry> {
    await this.requireRoute(access, routeId);
    return this.read(routeId);
  }

  /** Loads (or replaces) the track from the text of a GPX or GeoJSON file. */
  async set(
    access: OrganizationAccess,
    routeId: string,
    file: { buffer: Buffer } | undefined,
    actor: Authenticated,
    meta: RequestMeta,
  ): Promise<RouteGeometry> {
    const route = await this.requireRoute(access, routeId);
    if (!file || file.buffer.length === 0 || file.buffer.length > ROUTE_GEOMETRY_MAX_BYTES) {
      throw ApiException.conflict('The track file is missing or too big', 'ROUTE_GEOMETRY_INVALID');
    }
    let points;
    try {
      points = parseRouteFile(file.buffer.toString('utf8'));
      assertRouteTrack(points);
      points = simplifyTrack(points);
      assertRouteTrack(points);
    } catch (error) {
      if (error instanceof GeometryError) {
        throw ApiException.conflict(error.message, 'ROUTE_GEOMETRY_INVALID');
      }
      throw error;
    }
    const lengthKm = trackLengthKm(points);
    const values = { points, pointCount: points.length, lengthKm: String(lengthKm) };
    await this.database.db.transaction(async (tx) => {
      await tx
        .insert(routeGeometries)
        .values({ routeId, ...values })
        .onConflictDoUpdate({
          target: routeGeometries.routeId,
          set: { ...values, updatedAt: new Date() },
        });
      // The company's own distance wins; the track only fills it in when it was left blank.
      if (route.distanceKm === null) {
        await tx
          .update(routes)
          .set({ distanceKm: String(lengthKm) })
          .where(eq(routes.id, routeId));
      }
    });
    this.cache.clear();
    await this.record('route.geometry_set', routeId, actor, meta, {
      organizationId: access.organization.id,
      points: points.length,
      lengthKm,
    });
    return this.read(routeId);
  }

  async remove(
    access: OrganizationAccess,
    routeId: string,
    actor: Authenticated,
    meta: RequestMeta,
  ): Promise<void> {
    await this.requireRoute(access, routeId);
    await this.database.db.delete(routeGeometries).where(eq(routeGeometries.routeId, routeId));
    this.cache.clear();
    await this.record('route.geometry_removed', routeId, actor, meta, {
      organizationId: access.organization.id,
    });
  }

  private async read(routeId: string): Promise<RouteGeometry> {
    const [row] = await this.database.db
      .select()
      .from(routeGeometries)
      .where(eq(routeGeometries.routeId, routeId));
    return row
      ? {
          routeId,
          points: row.points,
          lengthKm: Number(row.lengthKm),
          updatedAt: row.updatedAt.toISOString(),
        }
      : { routeId, points: [], lengthKm: 0, updatedAt: null };
  }

  private async requireRoute(access: OrganizationAccess, routeId: string) {
    const [route] = await this.database.db
      .select({ id: routes.id, distanceKm: routes.distanceKm })
      .from(routes)
      .where(and(eq(routes.id, routeId), eq(routes.organizationId, access.organization.id)));
    if (!route) throw new NotFoundException('Route not found');
    return route;
  }

  private record(
    action: string,
    routeId: string,
    actor: Authenticated,
    meta: RequestMeta,
    metadata: Record<string, unknown>,
  ) {
    return this.audit.record({
      action,
      actorUserId: actor.user.id,
      targetType: 'route',
      targetId: routeId,
      ip: meta.ip,
      metadata,
    });
  }
}
