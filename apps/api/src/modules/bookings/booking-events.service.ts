import {
  Injectable,
  Logger,
  type MessageEvent,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
  type OnApplicationShutdown,
} from '@nestjs/common';
import pg from 'pg';
import {
  asyncScheduler,
  filter,
  interval,
  map,
  merge,
  of,
  Subject,
  throttleTime,
  timer,
  takeUntil,
  type Observable,
} from 'rxjs';
import { DatabaseService } from '../../database/database.service.js';
import { concernsBooking, parseBookingEvent, type BookingEvent } from './booking-stream.js';

const CHANNEL = 'booking_events';
/** A stream tells the app at most once per second: a burst of changes is one reload. */
const THROTTLE_MS = 1000;
/** Proxies and phones drop silent connections: a ping keeps it alive and shows it is alive. */
const PING_MS = 20_000;
/** The app reconnects after this long (and reloads), so no stream lives for hours. */
const MAX_LIFETIME_MS = 10 * 60_000;
const RECONNECT_MS = 5_000;

/**
 * Pushes booking changes to the passenger's app (ADR-303), the same way as the taxi (ADR-298).
 * PostgreSQL announces every change of a booking, its payment, its trip and the car's position
 * (triggers, migration 0174) with NOTIFY; each API instance listens on
 * one connection and forwards them to the streams it holds, so it works with several instances and
 * no extra service. The stream only says «something changed»: the app asks the API for the data, so
 * who may see what stays decided in one place.
 */
@Injectable()
export class BookingEventsService
  implements OnApplicationBootstrap, OnModuleDestroy, OnApplicationShutdown
{
  private readonly logger = new Logger(BookingEventsService.name);
  private readonly events = new Subject<BookingEvent>();
  private readonly stopped = new Subject<void>();
  private client: pg.Client | null = null;
  private retry: ReturnType<typeof setTimeout> | null = null;
  private closing = false;
  private connectedOnce = false;

  constructor(private readonly database: DatabaseService) {}

  onApplicationBootstrap(): void {
    void this.connect();
  }

  /** Open streams end first, or closing the server would wait for them. */
  onModuleDestroy(): void {
    this.closing = true;
    this.stopped.next();
  }

  async onApplicationShutdown(): Promise<void> {
    if (this.retry) clearTimeout(this.retry);
    this.events.complete();
    await this.client?.end().catch(() => undefined);
  }

  /** Every event, for tests and internal listeners. */
  all(): Observable<BookingEvent> {
    return this.events.asObservable();
  }

  /** A passenger's booking: itself, its payment, its trip and the car on that trip. */
  bookingStream(bookingId: string, tripId: string): Observable<MessageEvent> {
    return this.wrap(
      this.events.pipe(filter((event) => concernsBooking(event, { bookingId, tripId }))),
    );
  }

  private wrap(source: Observable<BookingEvent>): Observable<MessageEvent> {
    const changed = source.pipe(
      throttleTime(THROTTLE_MS, asyncScheduler, { leading: true, trailing: true }),
      map((): MessageEvent => ({ data: { kind: 'changed' } })),
    );
    const ping = interval(PING_MS).pipe(map((): MessageEvent => ({ data: { kind: 'ping' } })));
    return merge(of<MessageEvent>({ data: { kind: 'ready' } }), changed, ping).pipe(
      takeUntil(merge(timer(MAX_LIFETIME_MS), this.stopped)),
    );
  }

  private async connect(): Promise<void> {
    if (this.closing) return;
    const client = new pg.Client(this.database.pool.options);
    // A dropped connection ends the stream's promise: listen again and tell everyone to reload.
    const lost = (error?: Error) => {
      if (this.client !== client) return;
      this.client = null;
      if (error) this.logger.warn(`Booking events connection lost: ${error.message}`);
      client.removeAllListeners();
      void client.end().catch(() => undefined);
      this.scheduleReconnect();
    };
    client.on('error', lost);
    client.on('end', () => lost());
    client.on('notification', (message) => {
      const event = message.channel === CHANNEL ? parseBookingEvent(message.payload) : null;
      if (event) this.events.next(event);
    });
    try {
      await client.connect();
      this.client = client;
      await client.query(`LISTEN ${CHANNEL}`);
      if (this.connectedOnce) this.events.next({ kind: 'resync' });
      this.connectedOnce = true;
    } catch (error) {
      this.client = null;
      this.logger.warn(`Booking events could not listen: ${(error as Error).message}`);
      client.removeAllListeners();
      void client.end().catch(() => undefined);
      this.scheduleReconnect();
    }
  }

  private scheduleReconnect(): void {
    if (this.closing || this.retry) return;
    this.retry = setTimeout(() => {
      this.retry = null;
      void this.connect();
    }, RECONNECT_MS);
  }
}
