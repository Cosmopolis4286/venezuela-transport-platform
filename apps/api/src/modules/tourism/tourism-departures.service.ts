import { HttpStatus, Injectable } from '@nestjs/common';
import type {
  SaveTourismDepartureRequest,
  TourismDeparture,
  TourismDepartureDetail,
  TourismItem,
} from '@vtp/shared-types';
import { and, asc, eq, gt } from 'drizzle-orm';
import { ApiException } from '../../common/errors/api.exception.js';
import { DatabaseService } from '../../database/database.service.js';
import { AuditService } from '../audit/audit.service.js';
import type { Authenticated, RequestMeta } from '../identity/sessions.service.js';
import { TourismService } from './tourism.service.js';
import { seatsHeld } from './tourism-bookings.service.js';
import { tourismDepartures, tourismItems } from './tourism.schema.js';

type Row = typeof tourismDepartures.$inferSelect;

const isUnique = (error: unknown) =>
  typeof error === 'object' &&
  error !== null &&
  (('code' in error && (error as { code?: string }).code === '23505') ||
    ('cause' in error && (error as { cause?: { code?: string } }).cause?.code === '23505'));

/** Dated departures of the tourism offers, with their seat limit (ADR-254). */
@Injectable()
export class TourismDeparturesService {
  constructor(
    private readonly database: DatabaseService,
    private readonly audit: AuditService,
    private readonly items: TourismService,
  ) {}

  /** Seats sold, or held while a booking waits for its payment (ADR-260). */
  private bookedSeats(ids: string[]): Promise<Map<string, number>> {
    return seatsHeld(this.database.db, ids);
  }

  private async view(
    rows: Row[],
    item: Pick<TourismItem, 'priceFrom'>,
  ): Promise<TourismDeparture[]> {
    const booked = await this.bookedSeats(rows.map((row) => row.id));
    return rows.map((row) => {
      const taken = booked.get(row.id) ?? 0;
      return {
        id: row.id,
        itemId: row.itemId,
        startsAt: row.startsAt.toISOString(),
        capacity: row.capacity,
        booked: taken,
        available: Math.max(0, row.capacity - taken),
        price: row.price ?? item.priceFrom,
        ownPrice: row.price,
        status: row.status,
      };
    });
  }

  /** `scope`: an operator's id; an offer of anyone else is «not found» for it (ADR-261). */
  private async item(id: string, scope?: string) {
    const [row] = await this.database.db.select().from(tourismItems).where(eq(tourismItems.id, id));
    if (!row || (scope && row.organizationId !== scope)) {
      throw new ApiException('NOT_FOUND', 'Offer not found', HttpStatus.NOT_FOUND);
    }
    return row;
  }

  /** The offer id of a departure, checking the scope. */
  private async itemOfDeparture(departureId: string, scope?: string): Promise<string> {
    const [row] = await this.database.db
      .select({ itemId: tourismDepartures.itemId })
      .from(tourismDepartures)
      .where(eq(tourismDepartures.id, departureId));
    if (!row) throw new ApiException('NOT_FOUND', 'Departure not found', HttpStatus.NOT_FOUND);
    await this.item(row.itemId, scope);
    return row.itemId;
  }

  /** Upcoming departures of a published offer that are still open, soonest first. */
  async listPublic(slug: string): Promise<TourismDeparture[]> {
    const [item] = await this.database.db
      .select()
      .from(tourismItems)
      .where(and(eq(tourismItems.slug, slug), eq(tourismItems.published, true)));
    if (!item) throw new ApiException('NOT_FOUND', 'Offer not found', HttpStatus.NOT_FOUND);
    const rows = await this.database.db
      .select()
      .from(tourismDepartures)
      .where(
        and(
          eq(tourismDepartures.itemId, item.id),
          eq(tourismDepartures.status, 'open'),
          gt(tourismDepartures.startsAt, new Date()),
        ),
      )
      .orderBy(asc(tourismDepartures.startsAt))
      .limit(24);
    return this.view(rows, item);
  }

  /** One departure of a published offer (what the booking form shows). */
  async getPublic(id: string): Promise<TourismDepartureDetail> {
    const [row] = await this.database.db
      .select()
      .from(tourismDepartures)
      .where(eq(tourismDepartures.id, id));
    const item = row ? await this.item(row.itemId) : null;
    if (!row || !item?.published) {
      throw new ApiException('NOT_FOUND', 'Departure not found', HttpStatus.NOT_FOUND);
    }
    return {
      departure: (await this.view([row], item))[0]!,
      offer: await this.items.get(item.id),
    };
  }

  /** All the departures of an offer, past and cancelled included. */
  async listAll(itemId: string, scope?: string): Promise<TourismDeparture[]> {
    const item = await this.item(itemId, scope);
    const rows = await this.database.db
      .select()
      .from(tourismDepartures)
      .where(eq(tourismDepartures.itemId, itemId))
      .orderBy(asc(tourismDepartures.startsAt));
    return this.view(rows, item);
  }

  private clean(input: SaveTourismDepartureRequest) {
    const startsAt = new Date(input.startsAt);
    if (Number.isNaN(startsAt.getTime())) {
      throw new ApiException('VALIDATION_FAILED', 'La fecha no es válida.', HttpStatus.BAD_REQUEST);
    }
    return {
      startsAt,
      capacity: input.capacity,
      price: input.price ? Number(input.price).toFixed(2) : null,
      status: input.status,
    };
  }

  async create(
    itemId: string,
    input: SaveTourismDepartureRequest,
    auth: Authenticated,
    meta: RequestMeta,
    scope?: string,
  ): Promise<TourismDeparture> {
    const item = await this.item(itemId, scope);
    const values = this.clean(input);
    if (values.startsAt.getTime() <= Date.now()) {
      throw new ApiException(
        'VALIDATION_FAILED',
        'La salida debe ser en una fecha futura.',
        HttpStatus.BAD_REQUEST,
      );
    }
    try {
      const [row] = await this.database.db
        .insert(tourismDepartures)
        .values({ ...values, itemId })
        .returning();
      await this.record('tourism.departure_created', row!.id, auth, meta);
      return (await this.view([row!], item))[0]!;
    } catch (error) {
      if (isUnique(error)) throw this.taken();
      throw error;
    }
  }

  async update(
    id: string,
    input: SaveTourismDepartureRequest,
    auth: Authenticated,
    meta: RequestMeta,
    scope?: string,
  ): Promise<TourismDeparture> {
    await this.itemOfDeparture(id, scope);
    const [current] = await this.database.db
      .select()
      .from(tourismDepartures)
      .where(eq(tourismDepartures.id, id));
    if (!current) throw new ApiException('NOT_FOUND', 'Departure not found', HttpStatus.NOT_FOUND);
    const item = await this.item(current.itemId);
    const values = this.clean(input);
    const booked = (await this.bookedSeats([id])).get(id) ?? 0;
    if (input.capacity < booked) {
      throw ApiException.conflict(
        `Ya hay ${booked} cupos vendidos: la capacidad no puede ser menor.`,
      );
    }
    try {
      const [row] = await this.database.db
        .update(tourismDepartures)
        .set(values)
        .where(eq(tourismDepartures.id, id))
        .returning();
      await this.record('tourism.departure_updated', id, auth, meta);
      return (await this.view([row!], item))[0]!;
    } catch (error) {
      if (isUnique(error)) throw this.taken();
      throw error;
    }
  }

  async remove(id: string, auth: Authenticated, meta: RequestMeta, scope?: string): Promise<void> {
    await this.itemOfDeparture(id, scope);
    const booked = (await this.bookedSeats([id])).get(id) ?? 0;
    if (booked > 0) {
      throw ApiException.conflict('Ya tiene cupos vendidos: cancélala en lugar de borrarla.');
    }
    const deleted = await this.database.db
      .delete(tourismDepartures)
      .where(eq(tourismDepartures.id, id))
      .returning({ id: tourismDepartures.id });
    if (deleted.length === 0) {
      throw new ApiException('NOT_FOUND', 'Departure not found', HttpStatus.NOT_FOUND);
    }
    await this.record('tourism.departure_deleted', id, auth, meta);
  }

  private record(action: string, id: string, auth: Authenticated, meta: RequestMeta) {
    return this.audit.record({
      action,
      actorUserId: auth.user.id,
      targetType: 'tourism_departure',
      targetId: id,
      ip: meta.ip,
    });
  }

  private taken() {
    return ApiException.conflict('Ya hay una salida de esa oferta a esa hora.');
  }
}
