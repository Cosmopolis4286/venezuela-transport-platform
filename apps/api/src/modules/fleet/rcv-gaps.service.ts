import { Injectable } from '@nestjs/common';
import { todayInVenezuela, type RcvGap } from '@vtp/shared-types';
import { and, asc, eq, inArray, isNull, lt, or } from 'drizzle-orm';
import { DatabaseService } from '../../database/database.service.js';
import { organizations } from '../organizations/organizations.schema.js';
import { vehicleDocuments, vehicles } from './fleet.schema.js';

/**
 * Cars and motorcycles of the active taxi and moto lines that cannot take rides because their RCV
 * policy is missing or expired (ADR-072): staff chase them before the pilot opens and after.
 */
@Injectable()
export class RcvGapsService {
  constructor(private readonly database: DatabaseService) {}

  async list(): Promise<RcvGap[]> {
    const rows = await this.database.db
      .select({
        organizationId: organizations.id,
        legalName: organizations.legalName,
        tradeName: organizations.tradeName,
        phone: organizations.phone,
        operatedByPlatform: organizations.operatedByPlatform,
        vehicleId: vehicles.id,
        plate: vehicles.plate,
        label: vehicles.label,
        expiresOn: vehicleDocuments.expiresOn,
      })
      .from(vehicles)
      .innerJoin(organizations, eq(organizations.id, vehicles.organizationId))
      .leftJoin(
        vehicleDocuments,
        and(eq(vehicleDocuments.vehicleId, vehicles.id), eq(vehicleDocuments.kind, 'insurance')),
      )
      .where(
        and(
          eq(vehicles.active, true),
          eq(organizations.status, 'active'),
          inArray(organizations.type, ['taxi_line', 'moto_line']),
          or(
            isNull(vehicleDocuments.expiresOn),
            lt(vehicleDocuments.expiresOn, todayInVenezuela()),
          ),
        ),
      )
      .orderBy(asc(organizations.legalName), asc(vehicles.plate));
    return rows.map((r) => ({
      organization: {
        id: r.organizationId,
        name: r.tradeName ?? r.legalName,
        phone: r.phone,
        operatedByPlatform: r.operatedByPlatform,
      },
      vehicle: { id: r.vehicleId, plate: r.plate, label: r.label },
      status: r.expiresOn ? 'expired' : 'missing',
      expiredOn: r.expiresOn,
    }));
  }
}
