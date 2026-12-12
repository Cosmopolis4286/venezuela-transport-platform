import { Injectable } from '@nestjs/common';
import {
  apiErrorText,
  formatMoney,
  MAX_TAXI_PASSENGERS,
  TRANSPORT_MODE_LABELS,
  type Currency,
  type OnDemandMode,
  type StopSummary,
} from '@vtp/shared-types';
import { eq } from 'drizzle-orm';
import { ApiException } from '../../common/errors/api.exception.js';
import { DatabaseService } from '../../database/database.service.js';
import { users, type User } from '../identity/identity.schema.js';
import { TaxiService } from '../taxi/taxi.service.js';
import type { TelegramInbound } from './telegram-inbound.js';
import type { OutgoingTelegram, TelegramButton } from './telegram-sender.js';
import type { TelegramChatRow, TelegramChatState, TelegramDraft } from './telegram.schema.js';

export interface TelegramTurn {
  replies: OutgoingTelegram[];
  state: TelegramChatState;
  draft: TelegramDraft;
}

const STOP_BUTTONS_MAX = 40;
const modeName = (mode: OnDemandMode) => TRANSPORT_MODE_LABELS[mode].toLowerCase();
const fareText = (s: { currency: string; minFare: string; maxFare: string }) =>
  s.minFare === s.maxFare
    ? formatMoney(s.minFare, s.currency as Currency)
    : `${formatMoney(s.minFare, s.currency as Currency)} a ${formatMoney(s.maxFare, s.currency as Currency)}`;
const row = (...buttons: TelegramButton[]) => buttons;
const data = (text: string, callback: string): TelegramButton => ({ text, data: callback });

/**
 * The Telegram bot (ADR-084), for people who connected a chat to their account. Passengers ask for
 * a taxi or a motorcycle step by step (price first, like on WhatsApp) and see their ride; drivers
 * go online or offline, see the open requests, take one and mark pickup and arrival. Everything
 * goes through the same services as the apps, as the connected account. Money and documents stay
 * in the apps: the bot never asks for or shows bank data.
 */
@Injectable()
export class TelegramBot {
  constructor(
    private readonly database: DatabaseService,
    private readonly taxi: TaxiService,
  ) {}

  /** The menu for the connected chats of this person (a chat can be connected to both apps). */
  menu(chats: TelegramChatRow[], prefix = 'Hola 👋 Tu cuenta está conectada.'): TelegramTurn {
    const buttons: TelegramButton[][] = [];
    if (chats.some((c) => c.app === 'passenger')) {
      buttons.push(row(data('🚕 Pedir taxi o moto', 'p:taxi')), row(data('📍 Mi viaje', 'p:mine')));
    }
    if (chats.some((c) => c.app === 'transport')) {
      buttons.push(
        row(data('📋 Pedidos abiertos', 'd:requests'), data('🚗 Mi viaje', 'd:current')),
        row(data('🟢 En línea', 'd:online'), data('🔴 Fuera de línea', 'd:offline')),
      );
    }
    buttons.push(row(data('🔌 Desconectar Telegram', 'x:unlink')));
    return {
      state: 'menu',
      draft: {},
      replies: [{ text: `${prefix}\n¿Qué necesitas?`, buttons }],
    };
  }

  async handle(chats: TelegramChatRow[], inbound: TelegramInbound): Promise<TelegramTurn> {
    const passenger = chats.find((c) => c.app === 'passenger');
    const driver = chats.find((c) => c.app === 'transport');
    const stateful = passenger;
    const callback = inbound.callback?.data ?? '';
    const typed = inbound.text.trim().toLowerCase();
    try {
      if (
        !callback &&
        (typed === '/menu' || typed === '/start' || typed === 'menu' || typed === 'menú')
      ) {
        return this.menu(chats, '¡Hola! 👋');
      }
      if (!callback && (typed === '/cancelar' || typed === 'cancelar')) {
        return { ...this.menu(chats, 'Listo, no pedí nada.') };
      }
      if (callback === 'menu') return this.menu(chats, 'Menú');
      if (callback.startsWith('p:') && passenger) {
        return await this.passengerStep(passenger, callback.slice(2), await this.userOf(passenger));
      }
      if ((callback.startsWith('d:') || callback.startsWith('accept:')) && driver) {
        return await this.driverStep(driver, callback, await this.userOf(driver));
      }
      if (!callback && stateful) {
        return await this.passengerText(stateful, inbound, await this.userOf(stateful));
      }
      return this.menu(chats, 'No entendí 🙈');
    } catch (error) {
      if (error instanceof ApiException) {
        return {
          state: 'menu',
          draft: {},
          replies: [
            {
              text: `No se pudo: ${apiErrorText('es', { code: error.code, reason: error.reason, message: error.message })}`,
              buttons: [row(data('Menú', 'menu'))],
            },
          ],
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

  // --- Passenger ------------------------------------------------------------------------------

  private async passengerStep(
    chat: TelegramChatRow,
    action: string,
    user: User,
  ): Promise<TelegramTurn> {
    const draft = chat.draft ?? {};
    if (action === 'taxi') return this.startTaxi();
    if (action === 'mine') return this.myRide(user);
    if (action.startsWith('mode:')) {
      const mode = action.slice(5);
      if (mode !== 'car' && mode !== 'motorcycle') return this.startTaxi();
      return this.askFrom({ mode });
    }
    if (action.startsWith('from:') && draft.mode) {
      return this.askTo({ ...draft, fromStopId: action.slice(5) });
    }
    if (action.startsWith('to:') && draft.mode && draft.fromStopId) {
      return this.askAddress({ ...draft, toStopId: action.slice(3) });
    }
    if (action.startsWith('people:') && chat.state === 'taxi_passengers') {
      const n = Number(action.slice(7));
      if (!Number.isInteger(n) || n < 1 || n > MAX_TAXI_PASSENGERS) return this.startTaxi();
      return this.confirm({ ...draft, passengers: n });
    }
    if (action === 'yes' && draft.mode && draft.fromStopId && draft.toStopId && draft.address) {
      return this.order(user, draft);
    }
    if (action === 'no') {
      return {
        state: 'menu',
        draft: {},
        replies: [{ text: 'Listo, no pedí nada.', buttons: [row(data('Menú', 'menu'))] }],
      };
    }
    if (action.startsWith('cancel:')) {
      await this.taxi.cancelMine({ user }, action.slice(7), {});
      return {
        state: 'menu',
        draft: {},
        replies: [{ text: 'Viaje cancelado.', buttons: [row(data('Menú', 'menu'))] }],
      };
    }
    return this.startTaxi();
  }

  private async passengerText(
    chat: TelegramChatRow,
    inbound: TelegramInbound,
    user: User,
  ): Promise<TelegramTurn> {
    void user;
    const draft = chat.draft ?? {};
    if (chat.state === 'taxi_address') {
      const address = inbound.location
        ? `📍 https://maps.google.com/?q=${inbound.location.latitude},${inbound.location.longitude}`
        : inbound.text.trim();
      if (address.length < 5) {
        return {
          state: chat.state,
          draft,
          replies: [
            {
              text: 'Escribe la calle, el sector y una referencia (o comparte tu ubicación 📍). Para salir escribe /cancelar.',
            },
          ],
        };
      }
      const next = { ...draft, address: address.slice(0, 200) };
      return draft.mode === 'motorcycle'
        ? this.confirm({ ...next, passengers: 1 })
        : this.askPassengers(next);
    }
    return this.menuFor(chat);
  }

  private menuFor(chat: TelegramChatRow): TelegramTurn {
    return this.menu([chat], 'No entendí 🙈. Usa los botones.');
  }

  private async startTaxi(): Promise<TelegramTurn> {
    const modes: OnDemandMode[] = [];
    for (const mode of ['motorcycle', 'car'] as const) {
      if ((await this.taxi.stretchCatalog(mode)).length) modes.push(mode);
    }
    if (!modes.length) {
      return {
        state: 'menu',
        draft: {},
        replies: [
          {
            text: 'Ahora mismo no hay taxis ni motos que se pidan por aquí en tu zona.',
            buttons: [row(data('Menú', 'menu'))],
          },
        ],
      };
    }
    if (modes.length === 1) return this.askFrom({ mode: modes[0]! });
    return {
      state: 'menu',
      draft: {},
      replies: [
        {
          text: '¿En qué quieres ir?',
          buttons: [
            row(data('🛵 Moto (1 persona)', 'p:mode:motorcycle'), data('🚕 Taxi', 'p:mode:car')),
          ],
        },
      ],
    };
  }

  private async fromStops(mode: OnDemandMode): Promise<StopSummary[]> {
    const seen = new Map<string, StopSummary>();
    for (const s of await this.taxi.stretchCatalog(mode))
      for (const stop of s.stops) seen.set(stop.id, stop);
    return [...seen.values()].sort((a, b) => a.name.localeCompare(b.name, 'es'));
  }

  private async toStops(mode: OnDemandMode, fromId: string) {
    return (await this.taxi.stretchCatalog(mode))
      .filter((s) => s.stops.some((x) => x.id === fromId))
      .map((s) => ({ stretch: s, stop: s.stops.find((x) => x.id !== fromId)! }))
      .sort((a, b) => a.stop.name.localeCompare(b.stop.name, 'es'));
  }

  private async askFrom(draft: TelegramDraft): Promise<TelegramTurn> {
    const stops = (await this.fromStops(draft.mode!)).slice(0, STOP_BUTTONS_MAX);
    return {
      state: 'menu',
      draft,
      replies: [
        {
          text: `${draft.mode === 'motorcycle' ? '🛵' : '🚕'} ¿Desde qué parada o sector sales?`,
          buttons: [
            ...stops.map((s) => row(data(`${s.name} · ${s.city}`, `p:from:${s.id}`))),
            row(data('Cancelar', 'p:no')),
          ],
        },
      ],
    };
  }

  private async askTo(draft: TelegramDraft): Promise<TelegramTurn> {
    const options = (await this.toStops(draft.mode!, draft.fromStopId!)).slice(0, STOP_BUTTONS_MAX);
    if (!options.length) return this.startTaxi();
    return {
      state: 'menu',
      draft,
      replies: [
        {
          text: '¿A dónde vas? Junto al nombre ves el precio.',
          buttons: [
            ...options.map((o) =>
              row(data(`${o.stop.name} · ${fareText(o.stretch)}`, `p:to:${o.stop.id}`)),
            ),
            row(data('Cancelar', 'p:no')),
          ],
        },
      ],
    };
  }

  private async askAddress(draft: TelegramDraft): Promise<TelegramTurn> {
    const from = (await this.fromStops(draft.mode!)).find((s) => s.id === draft.fromStopId);
    return {
      state: 'taxi_address',
      draft,
      replies: [
        {
          text: `¿Dónde te buscamos${from ? `, cerca de ${from.name}` : ''}? Escribe la calle, el sector y una referencia, o comparte tu ubicación 📍. Para salir escribe /cancelar.`,
        },
      ],
    };
  }

  private askPassengers(draft: TelegramDraft): TelegramTurn {
    const counts = Array.from({ length: Math.min(MAX_TAXI_PASSENGERS, 4) }, (_, i) => i + 1);
    return {
      state: 'taxi_passengers',
      draft,
      replies: [
        {
          text: '¿Cuántas personas van?',
          buttons: [counts.map((n) => data(String(n), `p:people:${n}`))],
        },
      ],
    };
  }

  private async confirm(draft: TelegramDraft): Promise<TelegramTurn> {
    const option = (await this.toStops(draft.mode!, draft.fromStopId!)).find(
      (o) => o.stop.id === draft.toStopId,
    );
    const from = option?.stretch.stops.find((s) => s.id === draft.fromStopId);
    if (!option || !from) return this.startTaxi();
    const people = draft.passengers === 1 ? '1 persona' : `${draft.passengers} personas`;
    return {
      state: 'menu',
      draft,
      replies: [
        {
          text: `Revisa tu pedido:\n${draft.mode === 'motorcycle' ? '🛵 Moto' : '🚕 Taxi'} de ${from.name} a ${option.stop.name}\n📍 Te buscan en: ${draft.address}\n👤 ${people}\n💵 Precio: ${fareText(option.stretch)}, se le paga al conductor.\n\n¿Lo pido?`,
          buttons: [row(data('✅ Pedir', 'p:yes'), data('❌ Cancelar', 'p:no'))],
        },
      ],
    };
  }

  private async order(user: User, draft: TelegramDraft): Promise<TelegramTurn> {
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
    return {
      state: 'menu',
      draft: {},
      replies: [
        {
          text: `¡Listo, ya lo pedí! ✅ Los conductores de la zona ya lo están viendo. Te escribo aquí apenas uno lo tome.`,
          buttons: [row(data('📍 Mi viaje', 'p:mine'))],
        },
      ],
    };
  }

  private async myRide(user: User): Promise<TelegramTurn> {
    const [ride] = (await this.taxi.listMine(user.id, { limit: 1 })).filter((r) =>
      ['requested', 'accepted', 'in_progress'].includes(r.status),
    );
    if (!ride) {
      return {
        state: 'menu',
        draft: {},
        replies: [{ text: 'No tienes un viaje en curso.', buttons: [row(data('Menú', 'menu'))] }],
      };
    }
    const kind = modeName(ride.mode);
    const where = ride.from && ride.to ? `de ${ride.from.name} a ${ride.to.name}` : '';
    const state =
      ride.status === 'requested'
        ? 'esperando un conductor'
        : ride.status === 'accepted'
          ? 'un conductor ya va en camino'
          : 'en curso';
    return {
      state: 'menu',
      draft: {},
      replies: [
        {
          text: `Tu ${kind} ${where}: ${state}.`,
          buttons: [
            ...(ride.status !== 'in_progress'
              ? [row(data('❌ Cancelar viaje', `p:cancel:${ride.id}`))]
              : []),
            row(data('Menú', 'menu')),
          ],
        },
      ],
    };
  }

  // --- Driver ---------------------------------------------------------------------------------

  private async driverStep(
    chat: TelegramChatRow,
    action: string,
    user: User,
  ): Promise<TelegramTurn> {
    void chat;
    const back = [row(data('Menú', 'menu'))];
    const done = (text: string, extra: TelegramButton[][] = []): TelegramTurn => ({
      state: 'menu',
      draft: {},
      replies: [{ text, buttons: [...extra, ...back] }],
    });
    if (action === 'd:online' || action === 'd:offline') {
      await this.taxi.setAvailability({ user }, action === 'd:online', {});
      return done(
        action === 'd:online' ? '🟢 Estás en línea: verás los pedidos.' : '🔴 Saliste de línea.',
        action === 'd:online' ? [row(data('📋 Pedidos abiertos', 'd:requests'))] : [],
      );
    }
    const board = await this.taxi.driverBoard(user.id);
    if (action === 'd:requests') {
      if (!board.online)
        return done('Estás fuera de línea. Ponte en línea para ver pedidos.', [
          row(data('🟢 En línea', 'd:online')),
        ]);
      const list = board.requests.slice(0, 5);
      if (!list.length) return done('No hay pedidos abiertos ahora. Te aviso apenas llegue uno.');
      return {
        state: 'menu',
        draft: {},
        replies: [
          {
            text: list
              .map((r, i) => {
                const route =
                  r.from && r.to ? `${r.from.name} → ${r.to.name}` : (r.terminal?.name ?? '');
                const km = r.distanceKm !== null ? ` · ${r.distanceKm.toFixed(1)} km` : '';
                return `${i + 1}. ${modeName(r.mode)} ${route}${km}\n   📍 ${r.address} · ${r.passengers} pers.`;
              })
              .join('\n'),
            buttons: [
              ...list.map((r, i) => row(data(`✅ Aceptar ${i + 1}`, `accept:${r.id}`))),
              ...back,
            ],
          },
        ],
      };
    }
    if (action.startsWith('accept:')) {
      const rideId = action.slice(7);
      const request = board.requests.find((r) => r.id === rideId);
      if (request && request.kind !== 'stretch') {
        return done('Este pedido es de terminal: acéptalo en la app (hay que indicar el precio).');
      }
      const line = board.lines.find((l) => l.vehicles.length);
      if (!line) return done('No tienes un vehículo activo para tomar viajes.');
      await this.taxi.accept(
        { user },
        rideId,
        { organizationId: line.organization.id, vehicleId: line.vehicles[0]!.id },
        {},
      );
      return done('✅ ¡Es tuyo! Mira los datos en "Mi viaje".', [
        row(data('🚗 Mi viaje', 'd:current')),
      ]);
    }
    if (action === 'd:current') {
      const ride = board.current;
      if (!ride) return done('No tienes un viaje en curso.');
      const route =
        ride.from && ride.to ? `${ride.from.name} → ${ride.to.name}` : (ride.terminal?.name ?? '');
      const phone = ride.passenger.phone ? `\n📞 ${ride.passenger.phone}` : '';
      return {
        state: 'menu',
        draft: {},
        replies: [
          {
            text: `${modeName(ride.mode)} ${route}\n📍 ${ride.address}\n👤 ${ride.passenger.firstName ?? 'Pasajero'} · ${ride.passengers} pers.${phone}\n💵 ${formatMoney(ride.fare.amount, ride.fare.currency)}`,
            buttons: [
              ride.status === 'accepted'
                ? row(data('🚦 Recogí al pasajero', `d:pickup:${ride.id}`))
                : row(data('🏁 Llegamos', `d:complete:${ride.id}`)),
              ...back,
            ],
          },
        ],
      };
    }
    if (action.startsWith('d:pickup:') || action.startsWith('d:complete:')) {
      const [, step, rideId] = action.split(':') as [string, 'pickup' | 'complete', string];
      await this.taxi.driverStep({ user }, rideId!, step, {});
      return done(
        step === 'pickup' ? '🚦 Viaje iniciado.' : '🏁 Viaje terminado. ¡Gracias!',
        step === 'pickup' ? [row(data('🚗 Mi viaje', 'd:current'))] : [],
      );
    }
    return this.menu([chat], 'Menú');
  }
}
