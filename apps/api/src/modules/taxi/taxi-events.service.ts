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
  tap,
  throttleTime,
  timer,
  takeUntil,
  type Observable,
} from 'rxjs';
import { DatabaseService } from '../../database/database.service.js';
import {
  concernsDriverBoard,
  concernsRide,
  parseTaxiEvent,
  type TaxiEvent,
} from './taxi-stream.js';

const CHANNEL = 'taxi_events';
/** A stream tells the app at most once per second: a burst of changes is one reload. */
const THROTTLE_MS = 1000;
/** Proxies and phones drop silent connections: a ping keeps it alive and shows it is alive. */
const PING_MS = 20_000;
/** The app reconnects after this long (and reloads), so no stream lives for hours. */
const MAX_LIFETIME_MS = 10 * 60_000;
const RECONNECT_MS = 5_000;

/**
 * Pushes taxi changes to the apps (ADR-298). PostgreSQL announces every change of a ride and every
 * new position of a driver (triggers, migration 0171) with NOTIFY; each API instance listens on
 * one connection and forwards them to the streams it holds, so it works with several instances and
 * no extra service. The stream only says «something changed»: the app asks the API for the data, so
 * who may see what stays decided in one place.
 */
@Injectable()
export class TaxiEventsService
  implements OnApplicationBootstrap, OnModuleDestroy, OnApplicationShutdown
{
  private readonly logger = new Logger(TaxiEventsService.name);
  private readonly events = new Subject<TaxiEvent>();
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
  all(): Observable<TaxiEvent> {
    return this.events.asObservable();
  }

  /** A passenger's ride: its changes and the movement of the driver who takes it. */
  rideStream(rideId: string, driverId: string | null): Observable<MessageEvent> {
    let driver = driverId;
    return this.wrap(
      this.events.pipe(
        tap((event) => {
          if (event.kind === 'ride' && event.rideId === rideId) driver = event.driverId;
        }),
        filter((event) => concernsRide(event, { rideId, driverId: driver })),
      ),
    );
  }

  /** A driver's board: their ride and the requests that appear or are taken. */
  driverStream(userId: string): Observable<MessageEvent> {
    return this.wrap(this.events.pipe(filter((event) => concernsDriverBoard(event, userId))));
  }

  private wrap(source: Observable<TaxiEvent>): Observable<MessageEvent> {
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
      if (error) this.logger.warn(`Taxi events connection lost: ${error.message}`);
      client.removeAllListeners();
      void client.end().catch(() => undefined);
      this.scheduleReconnect();
    };
    client.on('error', lost);
    client.on('end', () => lost());
    client.on('notification', (message) => {
      const event = message.channel === CHANNEL ? parseTaxiEvent(message.payload) : null;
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
      this.logger.warn(`Taxi events could not listen: ${(error as Error).message}`);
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
