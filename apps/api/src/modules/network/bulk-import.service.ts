import { Injectable } from '@nestjs/common';
import {
  runsRoutes,
  type NetworkImportResult,
  type NetworkImportRow,
  type NetworkImportRowKind,
  type NetworkImportRowStatus,
} from '@vtp/shared-types';
import { and, eq, sql } from 'drizzle-orm';
import { DatabaseService } from '../../database/database.service.js';
import { AuditService } from '../audit/audit.service.js';
import type { Authenticated, RequestMeta } from '../identity/sessions.service.js';
import type { OrganizationAccess } from '../organizations/organization-access.js';
import { organizations, type OrganizationRow } from '../organizations/organizations.schema.js';
import { normalizeRif } from '../organizations/rif.js';
import { parseImport, type ImportRoute } from './bulk-import.js';
import { routes, stops, type StopRow } from './network.schema.js';
import { RoutesService } from './routes.service.js';
import { StopsService } from './stops.service.js';

const plain = (value: string) => value.normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase();
const stopKey = (name: string, city: string) => `${plain(name)}|${plain(city)}`;

/**
 * Loads stops, routes (as drafts), fares and schedules from one CSV (ADR-093). A check run reads
 * and validates everything; a write run does the same and only then writes, and only when no row
 * has an error. Stops and routes that already exist are left as they are, so the same file can be
 * sent again after a fix. Routes stay in draft: the line publishes them when it is ready.
 */
@Injectable()
export class NetworkImportService {
  constructor(
    private readonly database: DatabaseService,
    private readonly stopsService: StopsService,
    private readonly routesService: RoutesService,
    private readonly audit: AuditService,
  ) {}

  async run(
    csv: string,
    apply: boolean,
    actor: Authenticated,
    meta: RequestMeta,
  ): Promise<NetworkImportResult> {
    const parsed = parseImport(csv);
    const rows: NetworkImportRow[] = [];
    const add = (
      line: number,
      kind: NetworkImportRowKind,
      status: NetworkImportRowStatus,
      message: string | null = null,
    ) => rows.push({ line, kind, status, message });
    for (const e of parsed.errors) add(e.line, e.kind, 'error', e.message);

    // --- Stops: new ones, ones that exist, and a name repeated inside the file.
    const catalog = await this.catalog();
    const known = new Map(catalog.map((s) => [stopKey(s.name, s.city), s]));
    const inFile = new Set<string>();
    const newStops = [];
    for (const stop of parsed.stops) {
      const key = stopKey(stop.name, stop.city);
      if (inFile.has(key))
        add(stop.line, 'parada', 'error', 'Esa parada está repetida en el archivo');
      else if (known.has(key)) {
        inFile.add(key);
        add(stop.line, 'parada', 'exists', 'Ya está en el catálogo; no se modifica');
      } else {
        inFile.add(key);
        newStops.push(stop);
        add(stop.line, 'parada', 'ok');
      }
    }

    // --- Routes: organization, existing route, stops, fares and schedules.
    const resolve = (ref: string): string | null => {
      const [name, city] = ref.split('@').map((p) => p.trim());
      if (!name) return 'La parada está vacía';
      const matches = new Set<string>();
      for (const s of catalog) {
        if (plain(s.name) === plain(name) && (!city || plain(s.city) === plain(city))) {
          matches.add(stopKey(s.name, s.city));
        }
      }
      for (const s of parsed.stops) {
        if (plain(s.name) === plain(name) && (!city || plain(s.city) === plain(city))) {
          matches.add(stopKey(s.name, s.city));
        }
      }
      if (matches.size === 0)
        return `No existe la parada «${ref}» (ni en el catálogo ni en el archivo)`;
      if (matches.size > 1) return `«${ref}» hay en varias ciudades: escribe «nombre @ ciudad»`;
      return null;
    };

    const runnable: { route: ImportRoute; organization: OrganizationRow }[] = [];
    for (const route of parsed.routes) {
      const own = (status: NetworkImportRowStatus, message: string | null) => {
        add(route.line, 'ruta', status, message);
        for (const child of [...route.stops, ...route.fares, ...route.schedules]) {
          const kind: NetworkImportRowKind =
            'ref' in child ? 'tramo' : 'from' in child ? 'tarifa' : 'horario';
          add(child.line, kind, 'skipped', null);
        }
      };
      const rif = normalizeRif(route.rif);
      const [organization] = rif
        ? await this.database.db.select().from(organizations).where(eq(organizations.rif, rif))
        : [];
      if (!organization) {
        own('error', `No hay una organización con el RIF «${route.rif}»`);
        continue;
      }
      if (!runsRoutes(organization.type)) {
        own('error', 'Esa organización no publica rutas (solo empresas de buses y líneas)');
        continue;
      }
      const [existing] = await this.database.db
        .select({ id: routes.id })
        .from(routes)
        .where(
          and(
            eq(routes.organizationId, organization.id),
            sql`lower(${routes.name}) = ${route.name.toLowerCase()}`,
          ),
        );
      if (existing) {
        own('exists', 'La organización ya tiene una ruta con ese nombre; no se modifica');
        continue;
      }

      const problems: [number, NetworkImportRowKind, string][] = [];
      if (route.stops.length < 2)
        problems.push([route.line, 'ruta', 'Una ruta necesita al menos 2 tramos']);
      route.stops.forEach((s, i) => {
        const bad = resolve(s.ref);
        if (bad) problems.push([s.line, 'tramo', bad]);
        if (i === 0 && s.minutes !== 0)
          problems.push([s.line, 'tramo', 'El origen va en el minuto 0']);
        if (i > 0 && s.minutes <= route.stops[i - 1]!.minutes)
          problems.push([s.line, 'tramo', 'Cada parada se alcanza después de la anterior']);
      });
      const order = route.stops.map((s) => plain(s.ref.split('@')[0]!));
      const seenStops = new Set<string>();
      for (const s of route.stops) {
        const name = plain(s.ref);
        if (seenStops.has(name))
          problems.push([s.line, 'tramo', 'Una parada solo aparece una vez']);
        seenStops.add(name);
      }
      for (const f of route.fares) {
        const bad = resolve(f.from) ?? resolve(f.to);
        const from = order.indexOf(plain(f.from.split('@')[0]!));
        const to = order.indexOf(plain(f.to.split('@')[0]!));
        if (bad) problems.push([f.line, 'tarifa', bad]);
        else if (from < 0 || to < 0)
          problems.push([f.line, 'tarifa', 'La tarifa usa paradas que no son de esta ruta']);
        else if (from >= to)
          problems.push([f.line, 'tarifa', 'La tarifa va de una parada a otra posterior']);
      }
      if (!route.schedules.length) problems.push([route.line, 'ruta', 'Falta al menos un horario']);

      if (problems.length) {
        add(
          route.line,
          'ruta',
          'error',
          problems.find((p) => p[1] === 'ruta')?.[2] ??
            'Revisa las filas de esta ruta que tienen error',
        );
        for (const [line, kind, message] of problems.filter((p) => p[1] !== 'ruta')) {
          add(line, kind, 'error', message);
        }
        for (const p of problems.filter((p) => p[1] === 'ruta').slice(1))
          add(p[0], p[1], 'error', p[2]);
        continue;
      }
      add(route.line, 'ruta', 'ok');
      for (const s of route.stops) add(s.line, 'tramo', 'ok');
      for (const f of route.fares) add(f.line, 'tarifa', 'ok');
      for (const h of route.schedules) add(h.line, 'horario', 'ok');
      runnable.push({ route, organization });
    }

    const hasErrors = rows.some((r) => r.status === 'error');
    let applied = false;
    if (apply && !hasErrors) {
      applied = true;
      for (const stop of newStops) {
        try {
          await this.stopsService.create(
            {
              kind: stop.kind,
              name: stop.name,
              city: stop.city,
              state: stop.state,
              address: stop.address,
              latitude: stop.latitude,
              longitude: stop.longitude,
            },
            actor,
            meta,
          );
        } catch (error) {
          this.markFailed(rows, stop.line, error);
        }
      }
      const fresh = await this.catalog();
      const idOf = (ref: string): string => {
        const [name, city] = ref.split('@').map((p) => p.trim());
        return fresh.find(
          (s) => plain(s.name) === plain(name!) && (!city || plain(s.city) === plain(city)),
        )!.id;
      };
      for (const { route, organization } of runnable) {
        const access = { organization, membership: null } as unknown as OrganizationAccess;
        let createdId: string | null = null;
        try {
          const created = await this.routesService.create(
            access,
            {
              name: route.name,
              ...(route.mode ? { mode: route.mode } : {}),
              ...(route.scope ? { scope: route.scope } : {}),
              stops: route.stops.map((s) => ({
                stopId: idOf(s.ref),
                minutesFromOrigin: s.minutes,
              })),
            },
            actor,
            meta,
          );
          createdId = created.id;
          if (route.fares.length) {
            await this.routesService.replaceFares(
              access,
              created.id,
              route.fares.map((f) => ({
                fromStopId: idOf(f.from),
                toStopId: idOf(f.to),
                amount: f.amount,
                currency: f.currency,
              })),
              actor,
              meta,
            );
          }
          for (const h of route.schedules) {
            await this.routesService.addSchedule(
              access,
              created.id,
              {
                departureTime: h.departureTime,
                daysOfWeek: h.daysOfWeek,
                validFrom: h.validFrom,
                validUntil: h.validUntil,
                serviceClass: h.serviceClass,
                seats: h.seats,
              },
              actor,
              meta,
            );
          }
        } catch (error) {
          // A half-loaded route is removed so the file can be sent again.
          if (createdId) {
            await this.routesService.remove(access, createdId, actor, meta).catch(() => undefined);
          }
          this.markFailed(rows, route.line, error);
        }
      }
      await this.audit.record({
        action: 'network.imported',
        actorUserId: actor.user.id,
        targetType: 'network',
        ip: meta.ip,
        metadata: {
          stops: newStops.length,
          routes: runnable.length,
          failed: rows.filter((r) => r.status === 'error').length,
        },
      });
    }

    rows.sort((a, b) => a.line - b.line);
    const counts = { ok: 0, exists: 0, skipped: 0, error: 0 } satisfies Record<
      NetworkImportRowStatus,
      number
    >;
    for (const row of rows) counts[row.status]++;
    return { applied, rows, counts };
  }

  private markFailed(rows: NetworkImportRow[], line: number, error: unknown) {
    const row = rows.find((r) => r.line === line);
    const message = error instanceof Error ? error.message : 'No se pudo guardar';
    if (row) {
      row.status = 'error';
      row.message = message;
    }
  }

  private catalog(): Promise<StopRow[]> {
    return this.database.db.select().from(stops).where(eq(stops.active, true));
  }
}
