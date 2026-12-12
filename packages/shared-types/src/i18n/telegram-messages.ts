import { DEFAULT_LOCALE, type Locale } from './locales.js';

/**
 * What the Telegram bot says (ADR-086). Spanish is the source; the others must match its keys.
 * Plain text: Telegram messages carry no markup, so nothing needs escaping. Amounts come already
 * formatted for the chat's language.
 */
export interface TelegramMessages {
  mode: { motorcycle: string; car: string };
  common: {
    menu: string;
    cancel: string;
    failed: (reason: string) => string;
    notUnderstood: string;
  };
  link: {
    notConnected: string;
    badCode: string;
    connected: string;
    unlinked: string;
  };
  menu: {
    hello: string;
    whatNeed: string;
    orderRide: string;
    myRide: string;
    book: string;
    myTickets: string;
    requests: string;
    driverRide: string;
    online: string;
    offline: string;
    unlink: string;
  };
  passenger: {
    noVehicles: string;
    whichMode: string;
    moto: string;
    taxi: string;
    askFrom: (mode: 'motorcycle' | 'car') => string;
    askTo: string;
    askAddress: (near: string | null) => string;
    addressTooShort: string;
    askPeople: string;
    review: (
      mode: 'motorcycle' | 'car',
      from: string,
      to: string,
      address: string,
      people: number,
      fare: string,
    ) => string;
    order: string;
    didNotOrder: string;
    ordered: string;
    noRide: string;
    rideState: (
      mode: 'motorcycle' | 'car',
      where: string,
      state: 'requested' | 'accepted' | 'in_progress',
    ) => string;
    cancelRide: string;
    rideCancelled: string;
    rateAsk: string;
    rated: (stars: number) => string;
  };
  tickets: {
    none: string;
    title: string;
    line: (code: string, route: string, departs: string, status: string) => string;
    bookInApp: (url: string) => string;
  };
  driver: {
    nowOnline: string;
    nowOffline: string;
    mustBeOnline: string;
    noRequests: string;
    request: (
      n: number,
      mode: string,
      route: string,
      km: string | null,
      address: string,
      people: number,
    ) => string;
    accept: (n: number) => string;
    terminalInApp: string;
    noVehicle: string;
    accepted: string;
    noRide: string;
    currentRide: (
      mode: string,
      route: string,
      address: string,
      name: string,
      people: number,
      phone: string | null,
      fare: string,
    ) => string;
    pickedUp: string;
    pickup: string;
    complete: string;
    completed: string;
    noShow: string;
    noShowDone: string;
    release: string;
    released: string;
    acceptButton: string;
  };
}

const es: TelegramMessages = {
  mode: { motorcycle: 'moto', car: 'taxi' },
  common: {
    menu: 'Menú',
    cancel: 'Cancelar',
    failed: (reason) => `No se pudo: ${reason}`,
    notUnderstood: 'No entendí 🙈. Usa los botones.',
  },
  link: {
    notConnected:
      'Esta conversación todavía no está conectada a una cuenta. Abre la app de VTP, entra a tu perfil, toca "Conectar Telegram" y vuelve aquí con ese enlace.',
    badCode:
      'Ese enlace ya no sirve (se usó o venció). Genera uno nuevo en la app: perfil → "Conectar Telegram".',
    connected: '✅ ¡Listo! Telegram quedó conectado a tu cuenta. Aquí recibirás tus avisos.',
    unlinked:
      'Telegram desconectado. Ya no recibirás avisos aquí. Puedes volver a conectarlo desde la app.',
  },
  menu: {
    hello: '¡Hola! 👋',
    whatNeed: '¿Qué necesitas?',
    orderRide: '🚕 Pedir taxi o moto',
    myRide: '📍 Mi viaje',
    book: '🚌 Reservar puesto',
    myTickets: '🎫 Mis boletos',
    requests: '📋 Pedidos abiertos',
    driverRide: '🚗 Mi viaje',
    online: '🟢 En línea',
    offline: '🔴 Fuera de línea',
    unlink: '🔌 Desconectar Telegram',
  },
  passenger: {
    noVehicles: 'Ahora mismo no hay taxis ni motos que se pidan por aquí en tu zona.',
    whichMode: '¿En qué quieres ir?',
    moto: '🛵 Moto (1 persona)',
    taxi: '🚕 Taxi',
    askFrom: (mode) => `${mode === 'motorcycle' ? '🛵' : '🚕'} ¿Desde qué parada o sector sales?`,
    askTo: '¿A dónde vas? Junto al nombre ves el precio.',
    askAddress: (near) =>
      `¿Dónde te buscamos${near ? `, cerca de ${near}` : ''}? Escribe la calle, el sector y una referencia, o comparte tu ubicación 📍. Para salir escribe /cancelar.`,
    addressTooShort:
      'Escribe la calle, el sector y una referencia (o comparte tu ubicación 📍). Para salir escribe /cancelar.',
    askPeople: '¿Cuántas personas van?',
    review: (mode, from, to, address, people, fare) =>
      `Revisa tu pedido:\n${mode === 'motorcycle' ? '🛵 Moto' : '🚕 Taxi'} de ${from} a ${to}\n📍 Te buscan en: ${address}\n👤 ${people === 1 ? '1 persona' : `${people} personas`}\n💵 Precio: ${fare}, se le paga al conductor.\n\n¿Lo pido?`,
    order: '✅ Pedir',
    didNotOrder: 'Listo, no pedí nada.',
    ordered:
      '¡Listo, ya lo pedí! ✅ Los conductores de la zona ya lo están viendo. Te escribo aquí apenas uno lo tome.',
    noRide: 'No tienes un viaje en curso.',
    rideState: (mode, where, state) =>
      `Tu ${mode === 'motorcycle' ? 'moto' : 'taxi'} ${where}: ${
        state === 'requested'
          ? 'esperando un conductor'
          : state === 'accepted'
            ? 'un conductor ya va en camino'
            : 'en curso'
      }.`,
    cancelRide: '❌ Cancelar viaje',
    rideCancelled: 'Viaje cancelado.',
    rateAsk: 'Toca las estrellas:',
    rated: (stars) => `¡Gracias por calificar! ${'⭐'.repeat(stars)}`,
  },
  tickets: {
    none: 'No tienes boletos próximos.',
    title: 'Tus próximos boletos:',
    line: (code, route, departs, status) => `🎫 ${code} · ${route}\n   ${departs} · ${status}`,
    bookInApp: (url) =>
      `Reserva y paga tu puesto en la app (sin registrarte, con pago móvil o transferencia). Tu boleto QR queda en el teléfono.\n📲 ${url}`,
  },
  driver: {
    nowOnline: '🟢 Estás en línea: verás los pedidos.',
    nowOffline: '🔴 Saliste de línea.',
    mustBeOnline: 'Estás fuera de línea. Ponte en línea para ver pedidos.',
    noRequests: 'No hay pedidos abiertos ahora. Te aviso apenas llegue uno.',
    request: (n, mode, route, km, address, people) =>
      `${n}. ${mode} ${route}${km ? ` · ${km} km` : ''}\n   📍 ${address} · ${people} pers.`,
    accept: (n) => `✅ Aceptar ${n}`,
    terminalInApp: 'Este pedido es de terminal: acéptalo en la app (hay que indicar el precio).',
    noVehicle: 'No tienes un vehículo activo para tomar viajes.',
    accepted: '✅ ¡Es tuyo! Mira los datos en "Mi viaje".',
    noRide: 'No tienes un viaje en curso.',
    currentRide: (mode, route, address, name, people, phone, fare) =>
      `${mode} ${route}\n📍 ${address}\n👤 ${name} · ${people} pers.${phone ? `\n📞 ${phone}` : ''}\n💵 ${fare}`,
    pickedUp: '🚦 Viaje iniciado.',
    pickup: '🚦 Recogí al pasajero',
    complete: '🏁 Llegamos',
    completed: '🏁 Viaje terminado. ¡Gracias!',
    noShow: '🙅 El pasajero no llegó',
    noShowDone: 'Viaje cancelado: el pasajero no llegó. Le quedará un cobro para su próximo viaje.',
    release: '↩️ Devolver el viaje',
    released: 'Devolviste el viaje: otro conductor lo verá. Ojo: devolver seguido tiene costo.',
    acceptButton: '✅ Aceptar',
  },
};

const en: TelegramMessages = {
  mode: { motorcycle: 'motorcycle', car: 'taxi' },
  common: {
    menu: 'Menu',
    cancel: 'Cancel',
    failed: (reason) => `Could not do it: ${reason}`,
    notUnderstood: 'I did not understand 🙈. Use the buttons.',
  },
  link: {
    notConnected:
      'This chat is not connected to an account yet. Open the VTP app, go to your profile, tap "Connect Telegram" and come back here with that link.',
    badCode:
      'That link no longer works (used or expired). Make a new one in the app: profile → "Connect Telegram".',
    connected: '✅ Done! Telegram is connected to your account. Your notices will arrive here.',
    unlinked:
      'Telegram disconnected. You will no longer get notices here. You can connect it again from the app.',
  },
  menu: {
    hello: 'Hello! 👋',
    whatNeed: 'What do you need?',
    orderRide: '🚕 Ask for a taxi or moto',
    myRide: '📍 My ride',
    book: '🚌 Book a seat',
    myTickets: '🎫 My tickets',
    requests: '📋 Open requests',
    driverRide: '🚗 My ride',
    online: '🟢 Online',
    offline: '🔴 Offline',
    unlink: '🔌 Disconnect Telegram',
  },
  passenger: {
    noVehicles: 'There are no taxis or motorcycles to ask for here in your area right now.',
    whichMode: 'How do you want to go?',
    moto: '🛵 Motorcycle (1 person)',
    taxi: '🚕 Taxi',
    askFrom: (mode) =>
      `${mode === 'motorcycle' ? '🛵' : '🚕'} Which stop or area are you leaving from?`,
    askTo: 'Where are you going? You see the price next to the name.',
    askAddress: (near) =>
      `Where do we pick you up${near ? `, near ${near}` : ''}? Type the street, the area and a landmark, or share your location 📍. Type /cancel to leave.`,
    addressTooShort:
      'Type the street, the area and a landmark (or share your location 📍). Type /cancel to leave.',
    askPeople: 'How many people are going?',
    review: (mode, from, to, address, people, fare) =>
      `Check your request:\n${mode === 'motorcycle' ? '🛵 Motorcycle' : '🚕 Taxi'} from ${from} to ${to}\n📍 Pickup: ${address}\n👤 ${people === 1 ? '1 person' : `${people} people`}\n💵 Price: ${fare}, paid to the driver.\n\nShall I ask for it?`,
    order: '✅ Ask for it',
    didNotOrder: 'Okay, I did not ask for anything.',
    ordered:
      'Done, it is requested! ✅ Drivers in the area can see it now. I will write here as soon as one takes it.',
    noRide: 'You have no ride in progress.',
    rideState: (mode, where, state) =>
      `Your ${mode === 'motorcycle' ? 'motorcycle' : 'taxi'} ${where}: ${
        state === 'requested'
          ? 'waiting for a driver'
          : state === 'accepted'
            ? 'a driver is on the way'
            : 'in progress'
      }.`,
    cancelRide: '❌ Cancel ride',
    rideCancelled: 'Ride cancelled.',
    rateAsk: 'Tap the stars:',
    rated: (stars) => `Thanks for rating! ${'⭐'.repeat(stars)}`,
  },
  tickets: {
    none: 'You have no upcoming tickets.',
    title: 'Your upcoming tickets:',
    line: (code, route, departs, status) => `🎫 ${code} · ${route}\n   ${departs} · ${status}`,
    bookInApp: (url) =>
      `Book and pay for your seat in the app (no sign-up needed, with mobile payment or transfer). Your QR ticket stays on your phone.\n📲 ${url}`,
  },
  driver: {
    nowOnline: '🟢 You are online: you will see the requests.',
    nowOffline: '🔴 You went offline.',
    mustBeOnline: 'You are offline. Go online to see requests.',
    noRequests: 'There are no open requests now. I will tell you as soon as one arrives.',
    request: (n, mode, route, km, address, people) =>
      `${n}. ${mode} ${route}${km ? ` · ${km} km` : ''}\n   📍 ${address} · ${people} pax`,
    accept: (n) => `✅ Accept ${n}`,
    terminalInApp: 'This is a terminal request: accept it in the app (you must set the price).',
    noVehicle: 'You have no active vehicle to take rides.',
    accepted: '✅ It is yours! See the details in "My ride".',
    noRide: 'You have no ride in progress.',
    currentRide: (mode, route, address, name, people, phone, fare) =>
      `${mode} ${route}\n📍 ${address}\n👤 ${name} · ${people} pax${phone ? `\n📞 ${phone}` : ''}\n💵 ${fare}`,
    pickedUp: '🚦 Ride started.',
    pickup: '🚦 I picked up the passenger',
    complete: '🏁 We arrived',
    completed: '🏁 Ride finished. Thank you!',
    noShow: '🙅 The passenger did not show up',
    noShowDone:
      'Ride cancelled: the passenger did not show up. They will owe a fee on their next ride.',
    release: '↩️ Give the ride back',
    released:
      'You gave the ride back: another driver will see it. Note: giving back often has a cost.',
    acceptButton: '✅ Accept',
  },
};

const ptBR: TelegramMessages = {
  mode: { motorcycle: 'moto', car: 'táxi' },
  common: {
    menu: 'Menu',
    cancel: 'Cancelar',
    failed: (reason) => `Não foi possível: ${reason}`,
    notUnderstood: 'Não entendi 🙈. Use os botões.',
  },
  link: {
    notConnected:
      'Esta conversa ainda não está conectada a uma conta. Abra o app da VTP, entre no seu perfil, toque em "Conectar o Telegram" e volte aqui com esse link.',
    badCode:
      'Esse link não vale mais (já foi usado ou venceu). Gere um novo no app: perfil → "Conectar o Telegram".',
    connected: '✅ Pronto! O Telegram está conectado à sua conta. Seus avisos chegarão aqui.',
    unlinked:
      'Telegram desconectado. Você não receberá mais avisos aqui. Pode conectar de novo pelo app.',
  },
  menu: {
    hello: 'Olá! 👋',
    whatNeed: 'Do que você precisa?',
    orderRide: '🚕 Pedir táxi ou moto',
    myRide: '📍 Minha corrida',
    book: '🚌 Reservar lugar',
    myTickets: '🎫 Meus bilhetes',
    requests: '📋 Pedidos abertos',
    driverRide: '🚗 Minha corrida',
    online: '🟢 Online',
    offline: '🔴 Offline',
    unlink: '🔌 Desconectar o Telegram',
  },
  passenger: {
    noVehicles: 'Agora não há táxis nem motos para pedir por aqui na sua região.',
    whichMode: 'Em que você quer ir?',
    moto: '🛵 Moto (1 pessoa)',
    taxi: '🚕 Táxi',
    askFrom: (mode) => `${mode === 'motorcycle' ? '🛵' : '🚕'} De qual parada ou setor você sai?`,
    askTo: 'Para onde você vai? Ao lado do nome você vê o preço.',
    askAddress: (near) =>
      `Onde buscamos você${near ? `, perto de ${near}` : ''}? Escreva a rua, o setor e uma referência, ou compartilhe sua localização 📍. Para sair escreva /cancelar.`,
    addressTooShort:
      'Escreva a rua, o setor e uma referência (ou compartilhe sua localização 📍). Para sair escreva /cancelar.',
    askPeople: 'Quantas pessoas vão?',
    review: (mode, from, to, address, people, fare) =>
      `Confira seu pedido:\n${mode === 'motorcycle' ? '🛵 Moto' : '🚕 Táxi'} de ${from} para ${to}\n📍 Buscam você em: ${address}\n👤 ${people === 1 ? '1 pessoa' : `${people} pessoas`}\n💵 Preço: ${fare}, pago ao motorista.\n\nPeço?`,
    order: '✅ Pedir',
    didNotOrder: 'Certo, não pedi nada.',
    ordered:
      'Pronto, já pedi! ✅ Os motoristas da região já estão vendo. Escrevo aqui assim que um aceitar.',
    noRide: 'Você não tem uma corrida em andamento.',
    rideState: (mode, where, state) =>
      `Sua ${mode === 'motorcycle' ? 'moto' : 'táxi'} ${where}: ${
        state === 'requested'
          ? 'esperando um motorista'
          : state === 'accepted'
            ? 'um motorista já está a caminho'
            : 'em andamento'
      }.`,
    cancelRide: '❌ Cancelar corrida',
    rideCancelled: 'Corrida cancelada.',
    rateAsk: 'Toque nas estrelas:',
    rated: (stars) => `Obrigado por avaliar! ${'⭐'.repeat(stars)}`,
  },
  tickets: {
    none: 'Você não tem bilhetes próximos.',
    title: 'Seus próximos bilhetes:',
    line: (code, route, departs, status) => `🎫 ${code} · ${route}\n   ${departs} · ${status}`,
    bookInApp: (url) =>
      `Reserve e pague seu lugar no app (sem se cadastrar, com pagamento móvel ou transferência). Seu bilhete QR fica no celular.\n📲 ${url}`,
  },
  driver: {
    nowOnline: '🟢 Você está online: verá os pedidos.',
    nowOffline: '🔴 Você ficou offline.',
    mustBeOnline: 'Você está offline. Fique online para ver pedidos.',
    noRequests: 'Não há pedidos abertos agora. Aviso assim que chegar um.',
    request: (n, mode, route, km, address, people) =>
      `${n}. ${mode} ${route}${km ? ` · ${km} km` : ''}\n   📍 ${address} · ${people} pess.`,
    accept: (n) => `✅ Aceitar ${n}`,
    terminalInApp: 'Este pedido é de terminal: aceite no app (é preciso informar o preço).',
    noVehicle: 'Você não tem um veículo ativo para pegar corridas.',
    accepted: '✅ É seu! Veja os dados em "Minha corrida".',
    noRide: 'Você não tem uma corrida em andamento.',
    currentRide: (mode, route, address, name, people, phone, fare) =>
      `${mode} ${route}\n📍 ${address}\n👤 ${name} · ${people} pess.${phone ? `\n📞 ${phone}` : ''}\n💵 ${fare}`,
    pickedUp: '🚦 Corrida iniciada.',
    pickup: '🚦 Peguei o passageiro',
    complete: '🏁 Chegamos',
    completed: '🏁 Corrida terminada. Obrigado!',
    noShow: '🙅 O passageiro não apareceu',
    noShowDone:
      'Corrida cancelada: o passageiro não apareceu. Ele terá uma cobrança na próxima corrida.',
    release: '↩️ Devolver a corrida',
    released:
      'Você devolveu a corrida: outro motorista vai vê-la. Atenção: devolver sempre tem custo.',
    acceptButton: '✅ Aceitar',
  },
};

export const TELEGRAM_MESSAGES: Record<Locale, TelegramMessages> = { es, en, 'pt-BR': ptBR };

export function telegramMessages(locale: Locale | null | undefined): TelegramMessages {
  return TELEGRAM_MESSAGES[locale ?? DEFAULT_LOCALE] ?? es;
}
