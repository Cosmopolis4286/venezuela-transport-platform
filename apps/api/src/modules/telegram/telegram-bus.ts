import { Injectable } from '@nestjs/common';
import {
  addDaysIso,
  formatMoney,
  longDate,
  MAX_SEATS_PER_BOOKING,
  networkClock,
  telegramMessages,
  todayInVenezuela,
  type Currency,
  type Locale,
  type PassengerInput,
  type TelegramMessages,
} from '@vtp/shared-types';
import { AppConfigService } from '../../config/app-config.service.js';
import { BookingsService } from '../bookings/bookings.service.js';
import { TripsService } from '../bookings/trips.service.js';
import type { User } from '../identity/identity.schema.js';
import { SearchService } from '../network/search.service.js';
import { StopsService } from '../network/stops.service.js';
import type { TelegramInbound } from './telegram-inbound.js';
import type { TelegramButton } from './telegram-sender.js';
import type { TelegramChatRow, TelegramDraft } from './telegram.schema.js';
import type { TelegramTurn } from './telegram-bot.js';

const STOPS_MAX = 8;
const DEPARTURES_MAX = 8;
const DATE_BUTTONS = 4;
const row = (...buttons: TelegramButton[]) => buttons;
const data = (text: string, callback: string): TelegramButton => ({ text, data: callback });

/** "V-12345678", "e 87654321", "P-AB123456" → type and number; null when it does not look like one. */
export function parseDocument(
  text: string,
): { documentType: 'V' | 'E' | 'P'; documentNumber: string } | null {
  const match = /^\s*([VEPvep])\s*[-.\s]?\s*([A-Za-z0-9]{5,15})\s*$/.exec(text);
  if (!match) return null;
  const documentType = match[1]!.toUpperCase() as 'V' | 'E' | 'P';
  const documentNumber = match[2]!.toUpperCase();
  if (documentType !== 'P' && !/^\d{5,10}$/.test(documentNumber)) return null;
  return { documentType, documentNumber };
}

/** "María  Pérez de Soto" → first name and the rest; null when there is no last name. */
export function parsePersonName(text: string): { firstName: string; lastName: string } | null {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length < 2) return null;
  const name = { firstName: words[0]!, lastName: words.slice(1).join(' ') };
  const ok = (value: string) =>
    value.length >= 2 && value.length <= 60 && /^[\p{L}'’. -]+$/u.test(value);
  return ok(name.firstName) && ok(name.lastName) ? name : null;
}

/**
 * Booking bus seats from the chat (ADR-086): search stops by name, pick the day and the
 * departure, say how many travel, give each person's name and document, and the seats are held
 * for the hold time. Paying stays in the app (the bot never handles bank data). Seats are the
 * first free ones; the app lets people choose.
 */
@Injectable()
export class TelegramBusFlow {
  constructor(
    private readonly config: AppConfigService,
    private readonly stops: StopsService,
    private readonly search: SearchService,
    private readonly trips: TripsService,
    private readonly bookings: BookingsService,
  ) {}

  start(m: TelegramMessages): TelegramTurn {
    return { state: 'bus_from', draft: {}, replies: [{ text: m.bus.askFrom }] };
  }

  /** What the person typed while the bot waits for a stop, a name or a document. */
  async text(
    chat: TelegramChatRow,
    inbound: TelegramInbound,
    user: User,
    m: TelegramMessages,
  ): Promise<TelegramTurn> {
    const draft = chat.draft ?? {};
    const typed = inbound.text.trim();
    switch (chat.state) {
      case 'bus_from':
      case 'bus_to':
        return this.askStop(chat.state, draft, typed, m);
      case 'bus_name': {
        const name = parsePersonName(typed);
        if (!name) return { state: 'bus_name', draft, replies: [{ text: m.bus.badName }] };
        return {
          state: 'bus_document',
          draft: { ...draft, pendingName: name },
          replies: [{ text: m.bus.askDocument(`${name.firstName} ${name.lastName}`) }],
        };
      }
      case 'bus_document': {
        const document = parseDocument(typed);
        if (!document || !draft.pendingName) {
          return { state: 'bus_document', draft, replies: [{ text: m.bus.badDocument }] };
        }
        const travellers = [...(draft.travellers ?? []), { ...draft.pendingName, ...document }];
        const next: TelegramDraft = { ...draft, travellers, pendingName: undefined };
        if (travellers.length < (draft.seats ?? 1)) {
          return {
            state: 'bus_name',
            draft: next,
            replies: [{ text: m.bus.askName(travellers.length + 1, draft.seats ?? 1) }],
          };
        }
        return this.book(chat, next, user, m);
      }
      default:
        return this.start(m);
    }
  }

  /** `b:…` button taps. */
  async tap(
    chat: TelegramChatRow,
    action: string,
    m: TelegramMessages,
    locale: Locale,
  ): Promise<TelegramTurn> {
    const draft = chat.draft ?? {};
    if (action.startsWith('s:')) {
      const stopId = action.slice(2);
      if (chat.state === 'bus_from') {
        return {
          state: 'bus_to',
          draft: { busFromStopId: stopId },
          replies: [{ text: m.bus.askTo }],
        };
      }
      if (chat.state === 'bus_to' && draft.busFromStopId) {
        return this.askDate({ ...draft, busToStopId: stopId }, m, locale);
      }
      return this.start(m);
    }
    if (action.startsWith('d:') && draft.busFromStopId && draft.busToStopId) {
      return this.departures({ ...draft, busDate: action.slice(2) }, m, locale);
    }
    if (action.startsWith('t:') && draft.busFromStopId && draft.busToStopId && draft.busDate) {
      const [scheduleId, serviceDate] = action.slice(2).split(':');
      return this.askSeats({ ...draft, scheduleId, busServiceDate: serviceDate }, m);
    }
    if (action.startsWith('n:') && draft.scheduleId) {
      const seats = Number(action.slice(2));
      if (!Number.isInteger(seats) || seats < 1 || seats > MAX_SEATS_PER_BOOKING)
        return this.start(m);
      return {
        state: 'bus_name',
        draft: { ...draft, seats, travellers: [] },
        replies: [{ text: m.bus.askName(1, seats) }],
      };
    }
    return this.start(m);
  }

  private async askStop(
    state: 'bus_from' | 'bus_to',
    draft: TelegramDraft,
    q: string,
    m: TelegramMessages,
  ) {
    if (q.length < 2) return { state, draft, replies: [{ text: m.bus.noStops(q) }] };
    const found = (await this.stops.search({ q })).slice(0, STOPS_MAX);
    if (!found.length) return { state, draft, replies: [{ text: m.bus.noStops(q) }] };
    return {
      state,
      draft,
      replies: [
        {
          text: m.bus.pickStop,
          buttons: found.map((s) => row(data(`${s.name} · ${s.city}`, `b:s:${s.id}`))),
        },
      ],
    };
  }

  private askDate(draft: TelegramDraft, m: TelegramMessages, locale: Locale): TelegramTurn {
    const today = todayInVenezuela();
    const days = Array.from({ length: DATE_BUTTONS }, (_, i) => addDaysIso(today, i));
    return {
      state: 'menu',
      draft,
      replies: [
        {
          text: m.bus.askDate,
          buttons: days.map((day, i) =>
            row(
              data(
                i === 0 ? `${m.bus.today} · ${longDate(day, locale)}` : longDate(day, locale),
                `b:d:${day}`,
              ),
            ),
          ),
        },
      ],
    };
  }

  private async departures(draft: TelegramDraft, m: TelegramMessages, locale: Locale) {
    const found = (
      await this.search.departures(draft.busFromStopId!, draft.busToStopId!, draft.busDate!)
    )
      .filter(
        (d) =>
          d.fare &&
          d.seatsAvailable > 0 &&
          !d.serviceNotice &&
          Date.parse(d.departsAt) > Date.now(),
      )
      .slice(0, DEPARTURES_MAX);
    if (!found.length) {
      const dates = this.askDate(draft, m, locale);
      return {
        ...dates,
        replies: [{ text: m.bus.noDepartures, buttons: dates.replies[0]!.buttons }],
      };
    }
    return {
      state: 'menu' as const,
      draft,
      replies: [
        {
          text: m.bus.pickDeparture,
          buttons: found.map((d) =>
            row(
              data(
                m.bus.departure(
                  networkClock(d.departsAt),
                  d.operator.tradeName ?? d.operator.legalName,
                  d.seatsAvailable,
                  formatMoney(d.fare!.amount, d.fare!.currency as Currency, locale),
                ),
                `b:t:${d.scheduleId}:${d.serviceDate}`,
              ),
            ),
          ),
        },
      ],
    };
  }

  private async askSeats(draft: TelegramDraft, m: TelegramMessages): Promise<TelegramTurn> {
    const availability = await this.trips.availability(
      draft.scheduleId!,
      draft.busServiceDate!,
      draft.busFromStopId!,
      draft.busToStopId!,
    );
    const free =
      this.freeSeats(availability).length ||
      (availability.headwayMinutes ? availability.capacity : 0);
    if (!availability.bookable || !free)
      return { ...this.start(m), replies: [{ text: m.bus.gone }] };
    const max = Math.min(free, MAX_SEATS_PER_BOOKING);
    return {
      state: 'menu',
      draft,
      replies: [
        {
          text: m.bus.askSeats(free),
          buttons: [Array.from({ length: max }, (_, i) => data(String(i + 1), `b:n:${i + 1}`))],
        },
      ],
    };
  }

  /** Seat numbers still free, front to back (empty on frequency service: open tickets). */
  private freeSeats(availability: Awaited<ReturnType<TripsService['availability']>>): string[] {
    if (availability.headwayMinutes !== null) return [];
    const taken = new Set(availability.takenSeats);
    const all = availability.layout
      ? [...availability.layout.seats]
          .sort((a, b) => a.deck - b.deck || a.row - b.row || a.column - b.column)
          .map((s) => s.number)
      : Array.from({ length: availability.capacity }, (_, i) => String(i + 1));
    return all.filter((n) => !taken.has(n));
  }

  private async book(
    chat: TelegramChatRow,
    draft: TelegramDraft,
    user: User,
    m: TelegramMessages,
  ): Promise<TelegramTurn> {
    const locale = chat.locale;
    const availability = await this.trips.availability(
      draft.scheduleId!,
      draft.busServiceDate!,
      draft.busFromStopId!,
      draft.busToStopId!,
    );
    const open = availability.headwayMinutes !== null;
    const seats = open ? [] : this.freeSeats(availability).slice(0, draft.travellers!.length);
    if (!availability.bookable || (!open && seats.length < draft.travellers!.length)) {
      return { ...this.start(m), replies: [{ text: m.bus.gone }] };
    }
    const passengers: PassengerInput[] = draft.travellers!.map((t, i) => ({
      ...t,
      ...(open ? {} : { seatNumber: seats[i]! }),
    }));
    const booking = await this.bookings.create(
      { user },
      {
        scheduleId: draft.scheduleId!,
        serviceDate: draft.busServiceDate!,
        fromStopId: draft.busFromStopId!,
        toStopId: draft.busToStopId!,
        passengers,
      },
      {},
    );
    const minutes = booking.expiresAt
      ? Math.max(1, Math.round((new Date(booking.expiresAt).getTime() - Date.now()) / 60_000))
      : this.config.get('BOOKING_HOLD_MINUTES');
    const appUrl = `${this.config.get('PUBLIC_WEB_URL').replace(/\/+$/, '')}/${locale}/app`;
    return {
      state: 'menu',
      draft: {},
      replies: [
        {
          text: `${m.bus.held(
            booking.code,
            booking.route.name,
            `${longDate(booking.trip.serviceDate, locale)} ${networkClock(booking.trip.departsAt)}`,
            formatMoney(booking.total.amount, booking.total.currency, locale),
            minutes,
          )}\n\n${m.bus.payInApp}`,
          buttons: [
            ...(this.config.get('PUBLIC_WEB_URL') ? [row({ text: '📲 App', url: appUrl })] : []),
            row(data(telegramMessages(locale).menu.myTickets, 'p:tickets')),
            row(data(m.common.menu, 'menu')),
          ],
        },
      ],
    };
  }
}
