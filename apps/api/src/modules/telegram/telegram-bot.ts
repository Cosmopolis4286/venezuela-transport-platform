import { Injectable } from '@nestjs/common';
import {
  apiErrorText,
  formatMoney,
  longDate,
  MAX_TAXI_PASSENGERS,
  networkClock,
  sharedMessages,
  telegramMessages,
  type Currency,
  type Locale,
  type OnDemandMode,
  type StopSummary,
  type TelegramMessages,
} from '@vtp/shared-types';
import { eq } from 'drizzle-orm';
import { ApiException } from '../../common/errors/api.exception.js';
import { AppConfigService } from '../../config/app-config.service.js';
import { DatabaseService } from '../../database/database.service.js';
import { BookingsService } from '../bookings/bookings.service.js';
import { users, type User } from '../identity/identity.schema.js';
import { TaxiService } from '../taxi/taxi.service.js';
import { TelegramBusFlow } from './telegram-bus.js';
import type { TelegramInbound } from './telegram-inbound.js';
import type { OutgoingTelegram, TelegramButton } from './telegram-sender.js';
import type { TelegramChatRow, TelegramChatState, TelegramDraft } from './telegram.schema.js';

export interface TelegramTurn {
  /** Whose state and draft these are: the passenger's by default; `both` resets every chat. */
  app?: 'passenger' | 'transport' | 'both';
  replies: OutgoingTelegram[];
  state: TelegramChatState;
  draft: TelegramDraft;
}

const STOP_BUTTONS_MAX = 40;
const TICKETS_MAX = 5;
const row = (...buttons: TelegramButton[]) => buttons;
const data = (text: string, callback: string): TelegramButton => ({ text, data: callback });

/** The language of a person's chats: the passenger chat's, else any. */
export const localeOfChats = (chats: TelegramChatRow[]): Locale =>
  (chats.find((c) => c.app === 'passenger') ?? chats[0])?.locale ?? 'es';

/** "3", "2,5", "150 bs", "$4" → an amount above zero and its currency (dollars unless bolívares are named). */
export function parsePrice(text: string): { amount: string; currency: Currency } | null {
  const match = /^\s*(\$)?\s*(\d{1,7}(?:[.,]\d{1,2})?)\s*(bs\.?|bsd|ves|usd|\$)?\s*$/i.exec(text);
  if (!match) return null;
  const amount = Number(match[2]!.replace(',', '.'));
  if (!(amount > 0)) return null;
  const unit = (match[3] ?? '').toLowerCase();
  return {
    amount: amount.toFixed(2),
    currency: unit.startsWith('bs') || unit === 'ves' ? 'VES' : 'USD',
  };
}

/**
 * The Telegram bot (ADR-086), for people who connected a chat to their account. Passengers ask for
 * a taxi or a motorcycle step by step (price first), see and cancel their ride, rate it, and see
 * their tickets; drivers go online or offline, see the open requests, take one, mark pickup and
 * arrival, report a no-show or give the ride back. Everything goes through the same services as
 * the apps, as the connected account. Money and documents stay in the apps: the bot never asks
 * for or shows bank data. Texts are in `telegramMessages` (es, en, pt-BR).
 */
@Injectable()
export class TelegramBot {
  constructor(
    private readonly database: DatabaseService,
    private readonly config: AppConfigService,
    private readonly taxi: TaxiService,
    private readonly bookings: BookingsService,
    private readonly bus: TelegramBusFlow,
  ) {}

  /** The menu for the connected chats of this person (a chat can be connected to both apps). */
  menu(chats: TelegramChatRow[], prefix?: string, guest = false): TelegramTurn {
    const m = telegramMessages(localeOfChats(chats));
    const buttons: TelegramButton[][] = [];
    if (chats.some((c) => c.app === 'passenger')) {
      buttons.push(
        row(data(m.menu.orderRide, 'p:taxi'), data(m.menu.myRide, 'p:mine')),
        ...(guest ? [] : [row(data(m.menu.book, 'p:book'), data(m.menu.myTickets, 'p:tickets'))]),
      );
    }
    if (chats.some((c) => c.app === 'transport')) {
      buttons.push(
        row(data(m.menu.requests, 'd:requests'), data(m.menu.driverRide, 'd:current')),
        row(data(m.menu.online, 'd:online'), data(m.menu.offline, 'd:offline')),
      );
    }
    buttons.push(row(data(m.menu.unlink, 'x:unlink')));
    return {
      app: 'both',
      state: 'menu',
      draft: {},
      replies: [{ text: `${prefix ?? m.menu.hello}\n${m.menu.whatNeed}`, buttons }],
    };
  }

  async handle(chats: TelegramChatRow[], inbound: TelegramInbound): Promise<TelegramTurn> {
    const locale = localeOfChats(chats);
    const m = telegramMessages(locale);
    const passenger = chats.find((c) => c.app === 'passenger');
    const driver = chats.find((c) => c.app === 'transport');
    const callback = inbound.callback?.data ?? '';
    const typed = inbound.text.trim().toLowerCase();
    try {
      const guest = passenger ? Boolean((await this.userOf(passenger)).guest) : false;
      if (!callback) {
        if (['/menu', '/start', 'menu', 'menú'].includes(typed))
          return this.menu(chats, undefined, guest);
        if (['/cancelar', '/cancel', 'cancelar', 'cancel'].includes(typed)) {
          return this.menu(chats, m.passenger.didNotOrder, guest);
        }
      }
      if (callback === 'menu') return this.menu(chats, m.common.menu, guest);
      if (callback.startsWith('b:') && passenger && !guest) {
        return await this.bus.tap(passenger, callback.slice(2), m, locale);
      }
      if (callback.startsWith('p:') && passenger) {
        return await this.passengerStep(
          passenger,
          callback.slice(2),
          await this.userOf(passenger),
          m,
        );
      }
      if ((callback.startsWith('d:') || callback.startsWith('accept:')) && driver) {
        return await this.driverStep(chats, callback, await this.userOf(driver), m);
      }
      if (!callback && driver?.state === 'driver_price') {
        return await this.driverPrice(driver, inbound.text, await this.userOf(driver), m, locale);
      }
      if (!callback && passenger && passenger.state.startsWith('bus_') && !guest) {
        return await this.bus.text(passenger, inbound, await this.userOf(passenger), m);
      }
      if (!callback && passenger) {
        return await this.passengerText(passenger, inbound, m);
      }
      return this.menu(chats, m.common.notUnderstood, guest);
    } catch (error) {
      if (error instanceof ApiException) {
        const reason = apiErrorText(locale, {
          code: error.code,
          reason: error.reason,
          message: error.message,
        });
        return {
          app: 'both',
          state: 'menu',
          draft: {},
          replies: [{ text: m.common.failed(reason), buttons: [row(data(m.common.menu, 'menu'))] }],
        };
      }
      throw error;
    }
  }

  private async userOf(chat: TelegramChatRow): Promise<User> {
    const [user] = await this.database.db.select().from(users).where(eq(users.id, chat.userId));
    if (!user || user.deletedAt) {
      throw ApiException.conflict('This account no longer exists', 'ACCOUNT_BLOCKED');
    }
    return user;
  }

  private done(m: TelegramMessages, text: string, extra: TelegramButton[][] = []): TelegramTurn {
    return {
      app: 'both',
      state: 'menu',
      draft: {},
      replies: [{ text, buttons: [...extra, row(data(m.common.menu, 'menu'))] }],
    };
  }

  private fareText(
    s: { currency: string; minFare: string; maxFare: string },
    locale: Locale,
  ): string {
    const money = (amount: string) => formatMoney(amount, s.currency as Currency, locale);
    return s.minFare === s.maxFare ? money(s.minFare) : `${money(s.minFare)} – ${money(s.maxFare)}`;
  }

  // --- Passenger ------------------------------------------------------------------------------

  private async passengerStep(
    chat: TelegramChatRow,
    action: string,
    user: User,
    m: TelegramMessages,
  ): Promise<TelegramTurn> {
    const draft = chat.draft ?? {};
    const locale = chat.locale;
    if (action === 'taxi') return this.startTaxi(m);
    if (action === 'mine') return this.myRide(user, m);
    if (action === 'book') return user.guest ? this.done(m, m.bus.needAccount) : this.bus.start(m);
    if (action === 'tickets') return this.tickets(user, m, locale);
    if (action.startsWith('mode:')) {
      const mode = action.slice(5);
      if (mode !== 'car' && mode !== 'motorcycle') return this.startTaxi(m);
      return this.askFrom({ mode }, m);
    }
    if (action.startsWith('from:') && draft.mode) {
      return this.askTo({ ...draft, fromStopId: action.slice(5) }, m, locale);
    }
    if (action.startsWith('to:') && draft.mode && draft.fromStopId) {
      return this.askAddress({ ...draft, toStopId: action.slice(3) }, m);
    }
    if (action.startsWith('people:') && chat.state === 'taxi_passengers') {
      const n = Number(action.slice(7));
      if (!Number.isInteger(n) || n < 1 || n > MAX_TAXI_PASSENGERS) return this.startTaxi(m);
      return this.confirm({ ...draft, passengers: n }, m, locale);
    }
    if (action === 'yes' && draft.mode && draft.fromStopId && draft.toStopId && draft.address) {
      return this.order(user, draft, m);
    }
    if (action === 'no') return this.done(m, m.passenger.didNotOrder);
    if (action.startsWith('cancel:')) {
      await this.taxi.cancelMine({ user }, action.slice(7), {});
      return this.done(m, m.passenger.rideCancelled);
    }
    if (action.startsWith('rate:')) {
      const [rideId, stars] = action.slice(5).split(':');
      const rating = Number(stars);
      if (!rideId || !Number.isInteger(rating) || rating < 1 || rating > 5)
        return this.menu([chat]);
      await this.taxi.rateMine(user.id, rideId, { rating });
      return this.done(m, m.passenger.rated(rating));
    }
    return this.startTaxi(m);
  }

  private async passengerText(
    chat: TelegramChatRow,
    inbound: TelegramInbound,
    m: TelegramMessages,
  ): Promise<TelegramTurn> {
    const draft = chat.draft ?? {};
    if (chat.state === 'taxi_address') {
      const address = inbound.location
        ? `📍 https://maps.google.com/?q=${inbound.location.latitude},${inbound.location.longitude}`
        : inbound.text.trim();
      if (address.length < 5) {
        return { state: chat.state, draft, replies: [{ text: m.passenger.addressTooShort }] };
      }
      const next = { ...draft, address: address.slice(0, 200) };
      return draft.mode === 'motorcycle'
        ? this.confirm({ ...next, passengers: 1 }, m, chat.locale)
        : this.askPassengers(next, m);
    }
    return this.menu([chat], m.common.notUnderstood);
  }

  private async startTaxi(m: TelegramMessages): Promise<TelegramTurn> {
    const modes: OnDemandMode[] = [];
    for (const mode of ['motorcycle', 'car'] as const) {
      if ((await this.taxi.stretchCatalog(mode)).length) modes.push(mode);
    }
    if (!modes.length) return this.done(m, m.passenger.noVehicles);
    if (modes.length === 1) return this.askFrom({ mode: modes[0]! }, m);
    return {
      state: 'menu',
      draft: {},
      replies: [
        {
          text: m.passenger.whichMode,
          buttons: [
            row(data(m.passenger.moto, 'p:mode:motorcycle'), data(m.passenger.taxi, 'p:mode:car')),
          ],
        },
      ],
    };
  }

  private async fromStops(mode: OnDemandMode): Promise<StopSummary[]> {
    const seen = new Map<string, StopSummary>();
    for (const s of await this.taxi.stretchCatalog(mode)) {
      for (const stop of s.stops) seen.set(stop.id, stop);
    }
    return [...seen.values()].sort((a, b) => a.name.localeCompare(b.name, 'es'));
  }

  private async toStops(mode: OnDemandMode, fromId: string) {
    return (await this.taxi.stretchCatalog(mode))
      .filter((s) => s.stops.some((x) => x.id === fromId))
      .map((s) => ({ stretch: s, stop: s.stops.find((x) => x.id !== fromId)! }))
      .sort((a, b) => a.stop.name.localeCompare(b.stop.name, 'es'));
  }

  private async askFrom(draft: TelegramDraft, m: TelegramMessages): Promise<TelegramTurn> {
    const stops = (await this.fromStops(draft.mode!)).slice(0, STOP_BUTTONS_MAX);
    return {
      state: 'menu',
      draft,
      replies: [
        {
          text: m.passenger.askFrom(draft.mode!),
          buttons: [
            ...stops.map((s) => row(data(`${s.name} · ${s.city}`, `p:from:${s.id}`))),
            row(data(m.common.cancel, 'p:no')),
          ],
        },
      ],
    };
  }

  private async askTo(
    draft: TelegramDraft,
    m: TelegramMessages,
    locale: Locale,
  ): Promise<TelegramTurn> {
    const options = (await this.toStops(draft.mode!, draft.fromStopId!)).slice(0, STOP_BUTTONS_MAX);
    if (!options.length) return this.startTaxi(m);
    return {
      state: 'menu',
      draft,
      replies: [
        {
          text: m.passenger.askTo,
          buttons: [
            ...options.map((o) =>
              row(
                data(`${o.stop.name} · ${this.fareText(o.stretch, locale)}`, `p:to:${o.stop.id}`),
              ),
            ),
            row(data(m.common.cancel, 'p:no')),
          ],
        },
      ],
    };
  }

  private async askAddress(draft: TelegramDraft, m: TelegramMessages): Promise<TelegramTurn> {
    const from = (await this.fromStops(draft.mode!)).find((s) => s.id === draft.fromStopId);
    return {
      state: 'taxi_address',
      draft,
      replies: [{ text: m.passenger.askAddress(from?.name ?? null) }],
    };
  }

  private askPassengers(draft: TelegramDraft, m: TelegramMessages): TelegramTurn {
    const counts = Array.from({ length: Math.min(MAX_TAXI_PASSENGERS, 4) }, (_, i) => i + 1);
    return {
      state: 'taxi_passengers',
      draft,
      replies: [
        {
          text: m.passenger.askPeople,
          buttons: [counts.map((n) => data(String(n), `p:people:${n}`))],
        },
      ],
    };
  }

  private async confirm(
    draft: TelegramDraft,
    m: TelegramMessages,
    locale: Locale,
  ): Promise<TelegramTurn> {
    const option = (await this.toStops(draft.mode!, draft.fromStopId!)).find(
      (o) => o.stop.id === draft.toStopId,
    );
    const from = option?.stretch.stops.find((s) => s.id === draft.fromStopId);
    if (!option || !from) return this.startTaxi(m);
    return {
      state: 'menu',
      draft,
      replies: [
        {
          text: m.passenger.review(
            draft.mode!,
            from.name,
            option.stop.name,
            draft.address!,
            draft.passengers ?? 1,
            this.fareText(option.stretch, locale),
          ),
          buttons: [row(data(m.passenger.order, 'p:yes'), data(`❌ ${m.common.cancel}`, 'p:no'))],
        },
      ],
    };
  }

  private async order(
    user: User,
    draft: TelegramDraft,
    m: TelegramMessages,
  ): Promise<TelegramTurn> {
    await this.taxi.request(
      { user },
      {
        kind: 'stretch',
        fromStopId: draft.fromStopId,
        toStopId: draft.toStopId,
        mode: draft.mode,
        address: draft.address!,
        passengers: draft.passengers ?? 1,
      },
      {},
    );
    return this.done(m, m.passenger.ordered, [row(data(m.menu.myRide, 'p:mine'))]);
  }

  private async myRide(user: User, m: TelegramMessages): Promise<TelegramTurn> {
    const [ride] = (await this.taxi.listMine(user.id, { limit: 1 })).filter((r) =>
      ['requested', 'accepted', 'in_progress'].includes(r.status),
    );
    if (!ride) return this.done(m, m.passenger.noRide);
    const where = ride.from && ride.to ? `${ride.from.name} → ${ride.to.name}` : '';
    const state = ride.status as 'requested' | 'accepted' | 'in_progress';
    return this.done(
      m,
      m.passenger.rideState(ride.mode, where, state),
      ride.status !== 'in_progress'
        ? [row(data(m.passenger.cancelRide, `p:cancel:${ride.id}`))]
        : [],
    );
  }

  private async tickets(user: User, m: TelegramMessages, locale: Locale): Promise<TelegramTurn> {
    const now = Date.now();
    const upcoming = (await this.bookings.listMine(user.id, { limit: 20 }))
      .filter(
        (b) =>
          (b.status === 'confirmed' || b.status === 'held') && Date.parse(b.trip.arrivesAt) > now,
      )
      .sort((a, b) => Date.parse(a.trip.departsAt) - Date.parse(b.trip.departsAt))
      .slice(0, TICKETS_MAX);
    if (!upcoming.length) return this.done(m, m.tickets.none);
    const status = sharedMessages(locale).bookingStatus;
    const lines = upcoming.map((b) =>
      m.tickets.line(
        b.code,
        b.route.name,
        `${longDate(b.trip.serviceDate, locale)} ${networkClock(b.trip.departsAt)}`,
        status[b.status],
      ),
    );
    return this.done(m, `${m.tickets.title}\n${lines.join('\n')}`);
  }

  /** The price a driver typed for a terminal ride; accepts the ride with it. */
  private async driverPrice(
    chat: TelegramChatRow,
    text: string,
    user: User,
    m: TelegramMessages,
    locale: Locale,
  ): Promise<TelegramTurn> {
    const draft = chat.draft ?? {};
    const price = parsePrice(text);
    if (!price || !draft.rideId || !draft.organizationId || !draft.vehicleId) {
      return {
        app: 'transport',
        state: 'driver_price',
        draft,
        replies: [{ text: m.driver.badPrice }],
      };
    }
    await this.taxi.accept(
      { user },
      draft.rideId,
      {
        organizationId: draft.organizationId,
        vehicleId: draft.vehicleId,
        fareAmount: price.amount,
        fareCurrency: price.currency,
      },
      {},
    );
    void locale;
    return this.done(m, m.driver.accepted, [row(data(m.menu.driverRide, 'd:current'))]);
  }

  // --- Driver ---------------------------------------------------------------------------------

  private async driverStep(
    chats: TelegramChatRow[],
    action: string,
    user: User,
    m: TelegramMessages,
  ): Promise<TelegramTurn> {
    const locale = localeOfChats(chats);
    if (action === 'd:online' || action === 'd:offline') {
      const online = action === 'd:online';
      await this.taxi.setAvailability({ user }, online, {});
      return this.done(
        m,
        online ? m.driver.nowOnline : m.driver.nowOffline,
        online ? [row(data(m.menu.requests, 'd:requests'))] : [],
      );
    }
    const board = await this.taxi.driverBoard(user.id);
    const modeName = (mode: OnDemandMode) => m.mode[mode];
    if (action === 'd:requests') {
      if (!board.online) {
        return this.done(m, m.driver.mustBeOnline, [row(data(m.menu.online, 'd:online'))]);
      }
      const list = board.requests.slice(0, 5);
      if (!list.length) return this.done(m, m.driver.noRequests);
      return {
        state: 'menu',
        draft: {},
        replies: [
          {
            text: list
              .map((r, i) =>
                m.driver.request(
                  i + 1,
                  modeName(r.mode),
                  r.from && r.to ? `${r.from.name} → ${r.to.name}` : (r.terminal?.name ?? ''),
                  r.distanceKm !== null ? r.distanceKm.toFixed(1) : null,
                  r.address,
                  r.passengers,
                ),
              )
              .join('\n'),
            buttons: [
              ...list.map((r, i) => row(data(m.driver.accept(i + 1), `accept:${r.id}`))),
              row(data(m.common.menu, 'menu')),
            ],
          },
        ],
      };
    }
    if (action.startsWith('accept:')) {
      const rideId = action.slice(7);
      const request = board.requests.find((r) => r.id === rideId);
      const line = board.lines.find((l) => l.vehicles.length);
      if (!line) return this.done(m, m.driver.noVehicle);
      if (request && request.kind !== 'stretch') {
        // Terminal rides have no fixed fare: the driver types the price (ADR-086).
        return {
          app: 'transport',
          state: 'driver_price',
          draft: { rideId, organizationId: line.organization.id, vehicleId: line.vehicles[0]!.id },
          replies: [
            {
              text: m.driver.askPrice(
                `${request.terminal?.name ?? ''} · ${request.address}`.trim(),
              ),
            },
          ],
        };
      }
      await this.taxi.accept(
        { user },
        rideId,
        { organizationId: line.organization.id, vehicleId: line.vehicles[0]!.id },
        {},
      );
      return this.done(m, m.driver.accepted, [row(data(m.menu.driverRide, 'd:current'))]);
    }
    if (action === 'd:current') {
      const ride = board.current;
      if (!ride) return this.done(m, m.driver.noRide);
      const route =
        ride.from && ride.to ? `${ride.from.name} → ${ride.to.name}` : (ride.terminal?.name ?? '');
      const steps =
        ride.status === 'accepted'
          ? [
              row(data(m.driver.pickup, `d:pickup:${ride.id}`)),
              row(
                data(m.driver.noShow, `d:no_show:${ride.id}`),
                data(m.driver.release, `d:release:${ride.id}`),
              ),
            ]
          : [row(data(m.driver.complete, `d:complete:${ride.id}`))];
      return this.done(
        m,
        m.driver.currentRide(
          modeName(ride.mode),
          route,
          ride.address,
          ride.passenger.firstName ?? '—',
          ride.passengers,
          ride.passenger.phone,
          formatMoney(ride.fare.amount, ride.fare.currency, locale),
        ),
        steps,
      );
    }
    const step = /^d:(pickup|complete|release|no_show):([0-9a-f-]{36})$/.exec(action);
    if (step) {
      const kind = step[1] as 'pickup' | 'complete' | 'release' | 'no_show';
      await this.taxi.driverStep({ user }, step[2]!, kind, {});
      const text = {
        pickup: m.driver.pickedUp,
        complete: m.driver.completed,
        release: m.driver.released,
        no_show: m.driver.noShowDone,
      }[kind];
      return this.done(
        m,
        text,
        kind === 'pickup' ? [row(data(m.menu.driverRide, 'd:current'))] : [],
      );
    }
    return this.menu(chats, m.common.menu);
  }
}
