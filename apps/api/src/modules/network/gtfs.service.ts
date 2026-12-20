import { Injectable } from '@nestjs/common';
import { todayInVenezuela } from '@vtp/shared-types';
import { and, asc, eq, gte, isNull, ne, or } from 'drizzle-orm';
import { AppConfigService } from '../../config/app-config.service.js';
import { DatabaseService } from '../../database/database.service.js';
import { organizations } from '../organizations/organizations.schema.js';
import { buildGtfs } from './gtfs.js';
import { closedDatesBySchedule } from './closures.js';
import { routeSchedules, routes, routeStops, stops } from './network.schema.js';
import { isRiverTransportEnabled } from './river-transport.js';
import { zip } from './zip.js';

/** The public GTFS feed of the active routes, for Google Maps, Moovit and the like (ADR-081). */
@Injectable()
export class GtfsService {
  constructor(
    private readonly database: DatabaseService,
    private readonly config: AppConfigService,
  ) {}

  async feed(): Promise<Buffer> {
    const db = this.database.db;
    const today = todayInVenezuela();
    // Boats are in the feed only while river transport is on (ADR-179).
    const boats = await isRiverTransportEnabled(db);
    const routeRows = await db
      .select({
        id: routes.id,
        name: routes.name,
        mode: routes.mode,
        organizationId: routes.organizationId,
        agencyName: organizations.tradeName,
        legalName: organizations.legalName,
      })
      .from(routes)
      .innerJoin(organizations, eq(organizations.id, routes.organizationId))
      .where(
        and(
          eq(routes.status, 'active'),
          eq(organizations.status, 'active'),
          boats ? undefined : ne(routes.mode, 'boat'),
        ),
      );
    const [stopRows, pathRows, scheduleRows] = await Promise.all([
      db.select().from(stops).where(eq(stops.active, true)),
      db.select().from(routeStops).orderBy(asc(routeStops.routeId), asc(routeStops.sequence)),
      db
        .select()
        .from(routeSchedules)
        .where(
          and(
            eq(routeSchedules.active, true),
            // Departures a driver published for one day are not a timetable.
            isNull(routeSchedules.publishedByUserId),
            or(isNull(routeSchedules.validUntil), gte(routeSchedules.validUntil, today)),
          ),
        ),
    ]);
    const closed = await closedDatesBySchedule(
      db,
      scheduleRows.map((s) => ({ id: s.id, routeId: s.routeId })),
      today,
    );
    const files = buildGtfs({
      agencies: [
        ...new Map(
          routeRows.map((r) => [
            r.organizationId,
            { id: r.organizationId, name: r.agencyName ?? r.legalName },
          ]),
        ).values(),
      ],
      stops: stopRows.flatMap((s) =>
        s.location ? [{ id: s.id, name: s.name, lat: s.location.y, lon: s.location.x }] : [],
      ),
      routes: routeRows.map((r) => ({
        id: r.id,
        agencyId: r.organizationId,
        name: r.name,
        mode: r.mode,
        stops: pathRows
          .filter((p) => p.routeId === r.id)
          .map((p) => ({ stopId: p.stopId, minutesFromOrigin: p.minutesFromOrigin })),
      })),
      schedules: scheduleRows.map((s) => ({
        id: s.id,
        routeId: s.routeId,
        departureTime: s.departureTime,
        daysOfWeek: s.daysOfWeek,
        validFrom: s.validFrom,
        validUntil: s.validUntil,
        headwayMinutes: s.headwayMinutes,
        lastDepartureTime: s.lastDepartureTime,
        closedDates: [...(closed.get(s.id) ?? [])].sort(),
      })),
      webUrl: this.config.get('PUBLIC_WEB_URL').replace(/\/+$/, ''),
      today,
    });
    return zip(files);
  }
}
