import { LOCALES, type Locale } from '../i18n/locales.js';

/**
 * Help center (ADR-171, ADR-172): questions, guides and news for operators, drivers and
 * passengers. The platform edits them in the admin panel (table `help_entries`); while none were
 * saved, `HELP_DEFAULTS` is what everyone sees. Framework-free: plain data and helpers.
 */

export const HELP_KINDS = ['faq', 'guide', 'news'] as const;
export type HelpKind = (typeof HELP_KINDS)[number];

export const HELP_AUDIENCES = ['organization', 'driver', 'passenger'] as const;
export type HelpAudience = (typeof HELP_AUDIENCES)[number];

export const HELP_AUDIENCE_LABELS: Record<HelpAudience, string> = {
  organization: 'Empresas y líneas (portal)',
  driver: 'Conductores (app de transportistas)',
  passenger: 'Pasajeros (app)',
};

export const HELP_KIND_LABELS: Record<HelpKind, string> = {
  faq: 'Pregunta frecuente',
  guide: 'Guía',
  news: 'Novedad',
};

export const HELP_TITLE_MAX = 200;
export const HELP_BODY_MAX = 2000;

/** The text of one entry in one language. A guide's `body` is one step per line. */
export interface HelpText {
  title: string;
  body: string;
}

export type HelpContent = Partial<Record<Locale, HelpText>>;

/** What the admin writes. */
export interface HelpEntryDraft {
  kind: HelpKind;
  audiences: HelpAudience[];
  published: boolean;
  /** News only: when it shipped (YYYY-MM or YYYY-MM-DD). */
  date: string | null;
  /** Spanish is the source; the other languages fall back to it. */
  content: HelpContent;
  /** Published but hidden until this instant (ISO); null: visible as soon as it is published. */
  publishAt?: string | null;
  /** News only: tell the audience in the bell when it goes live (once; ADR-249). */
  notify?: boolean;
}

/** Where an entry stands for the people who read it. */
export type HelpEntryState = 'live' | 'scheduled' | 'draft';

export interface AdminHelpEntry extends HelpEntryDraft {
  id: string;
  /** Live for the readers, waiting for `publishAt`, or not published. */
  state: HelpEntryState;
  position: number;
  updatedAt: string;
  publishAt: string | null;
  notify: boolean;
  /** When the audience was told (null: not yet, or never asked to). */
  notifiedAt: string | null;
}

/** `GET /admin/help/preview`: an entry as one audience would see it, drafts and scheduled too. */
export interface HelpPreviewEntry extends HelpEntry {
  state: HelpEntryState;
  publishAt: string | null;
}

/** What an app shows: one language already chosen. */
export interface HelpEntry {
  id: string;
  kind: HelpKind;
  title: string;
  /** A guide's steps are the lines of `body`. */
  body: string;
  date: string | null;
}

/** Picks the text in `locale`, or Spanish, or whatever language exists. */
export function pickHelpText(content: HelpContent, locale: Locale): HelpText | null {
  return content[locale] ?? content.es ?? LOCALES.map((l) => content[l]).find(Boolean) ?? null;
}

export function helpSteps(body: string): string[] {
  return body
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
}

export interface HelpFaq {
  id: string;
  question: string;
  answer: string;
  /** Who sees it; omitted means everyone. */
  audience?: 'organization' | 'driver';
}

export interface HelpGuide {
  id: string;
  title: string;
  summary: string;
  steps: string[];
  audience?: 'organization' | 'driver';
  /** The user guide (docs/guides) that goes deeper. */
  doc?: string;
}

export interface HelpNews {
  /** When it shipped (YYYY-MM or YYYY-MM-DD). */
  date: string;
  title: string;
  text: string;
  audience?: 'organization' | 'driver';
}

const FAQ_ES: HelpFaq[] = [
  {
    id: 'sin-senal',
    question: '¿Qué pasa si me quedo sin señal?',
    answer:
      'La app de transportistas guarda lo que haces (validar boletos, ventas en efectivo, salida y llegada) y lo envía sola cuando vuelve la señal. Los boletos de tus pasajeros se validan sin conexión con el código QR.',
    audience: 'driver',
  },
  {
    id: 'validar-pin',
    question: 'Un pasajero no puede mostrar el QR, ¿cómo valido su boleto?',
    answer:
      'Pídele el PIN de su boleto (aparece debajo del QR en su app) o su documento y búscalo en la lista del viaje. También puedes validarlo a mano desde «Salidas y pasajeros».',
  },
  {
    id: 'cobros',
    question: '¿Cuándo y cómo recibo el dinero de los boletos?',
    answer:
      'Cada boleto pagado genera una ganancia en tu saldo, menos la comisión de la plataforma. En «Finanzas → Saldo» ves lo disponible y los pagos hechos. Los pagos se hacen en el ciclo acordado con la plataforma.',
    audience: 'organization',
  },
  {
    id: 'cancelar-salida',
    question: '¿Puedo cancelar una salida que ya tiene reservas?',
    answer:
      'Sí. Los pasajeros reciben un aviso y su dinero pasa a la cola de reembolsos. Para no perder pasajeros, es mejor mover la salida de hora que cancelarla.',
    audience: 'organization',
  },
  {
    id: 'asignar-conductor',
    question: '¿Cómo asigno el vehículo y el conductor de una salida?',
    answer:
      'En «Despacho» elige la salida, el vehículo y el conductor. El conductor ve el viaje en su app y los pasajeros ven su nombre, foto y placa.',
    audience: 'organization',
  },
  {
    id: 'equipo',
    question: '¿Cómo agrego a mi equipo (conductores, inspectores, personal)?',
    answer:
      'Desde el resumen de la organización invita a la persona por correo y elige su rol. Cada rol solo ve lo que le corresponde.',
    audience: 'organization',
  },
  {
    id: 'documentos',
    question: '¿Por qué me piden renovar documentos?',
    answer:
      'Licencia, certificado médico y papeles del vehículo tienen fecha de vencimiento. Te avisamos antes de que venzan; con un documento vencido no puedes recibir viajes hasta renovarlo.',
  },
  {
    id: 'taxi-linea',
    question: '¿Cómo se reparten los viajes de taxi o moto?',
    answer:
      'El pedido llega a todas las unidades en línea cerca del pasajero y se queda con la primera que lo acepta. Ponte «En línea» solo cuando puedas tomar viajes.',
    audience: 'driver',
  },
  {
    id: 'calificacion',
    question: '¿Qué pasa con las calificaciones bajas?',
    answer:
      'Los pasajeros califican el viaje. Si tu promedio baja de forma sostenida, la plataforma puede suspender temporalmente tu cuenta para revisarla. Puedes ver tus reseñas en la app.',
    audience: 'driver',
  },
  {
    id: 'cambiar-datos',
    question: '¿Cómo cambio mi correo, mi teléfono o mi contraseña?',
    answer:
      'En «Mi cuenta». Si no puedes entrar, usa «Olvidé mi contraseña» en la pantalla de inicio de sesión o escribe a soporte.',
  },
];

const GUIDES_ES: HelpGuide[] = [
  {
    id: 'primeros-pasos',
    title: 'Primeros pasos de una empresa',
    summary: 'De registrar la empresa a vender el primer boleto.',
    steps: [
      'Registra la empresa y sube sus documentos; el equipo de la plataforma los revisa.',
      'Con la empresa aprobada, crea tus rutas, paradas y tarifas.',
      'Registra tus vehículos con su mapa de asientos.',
      'Publica los horarios de salida.',
      'Invita a conductores e inspectores a tu equipo.',
    ],
    audience: 'organization',
    doc: 'empresas.md',
  },
  {
    id: 'dia-de-salida',
    title: 'El día de la salida',
    summary: 'Asignar, abordar, validar y cerrar un viaje.',
    steps: [
      'En «Despacho», asigna el vehículo y el conductor.',
      'El conductor marca la salida en su app («Voy saliendo» avisa a los pasajeros).',
      'Valida los boletos con el QR o el PIN al abordar.',
      'Al llegar, el conductor marca la llegada y el viaje se cierra.',
    ],
    doc: 'conductores.md',
  },
  {
    id: 'cobros-liquidaciones',
    title: 'Cobros y liquidaciones',
    summary: 'Entender tu saldo, la comisión y los pagos.',
    steps: [
      'Cada boleto pagado suma a tu saldo en la moneda de la tarifa.',
      'La plataforma descuenta su comisión y las devoluciones por cancelaciones.',
      'En «Finanzas → Saldo» revisas lo pendiente y los pagos hechos.',
      'En «Reportes» ves ventas y ocupación por ruta y por día.',
    ],
    audience: 'organization',
    doc: 'empresas.md',
  },
  {
    id: 'conducir-con-vtp',
    title: 'Conducir por tu cuenta con VTP',
    summary: 'Registro, documentos y cómo recibir viajes.',
    steps: [
      'Crea tu cuenta en la app de transportistas y envía tu solicitud con tus documentos.',
      'Cuando te aprueben, pasa a «En línea» para recibir viajes.',
      'Acepta un viaje, recoge al pasajero y márcalo como iniciado y terminado.',
      'Revisa «Mis cobros» y «Mi ganancia» para ver lo que ganas.',
    ],
    audience: 'driver',
    doc: 'conductores.md',
  },
  {
    id: 'ventas-efectivo',
    title: 'Vender un puesto en efectivo',
    summary: 'Cobrar a bordo y que quede registrado.',
    steps: [
      'En la app, entra en «Ventas en efectivo».',
      'Elige la salida y los puestos libres.',
      'Registra al pasajero y confirma el cobro.',
      'El puesto queda vendido para todos y el dinero se suma a tu cuenta con la plataforma.',
    ],
    audience: 'driver',
    doc: 'conductores.md',
  },
  {
    id: 'seguridad',
    title: 'Seguridad en el viaje',
    summary: 'Verificación del pasajero, SOS y viaje compartido.',
    steps: [
      'Antes de arrancar, revisa que el pasajero coincida con el viaje.',
      'El pasajero puede compartir su viaje con familiares desde su app.',
      'Ante una emergencia usa el botón SOS: avisa a la plataforma con tu ubicación.',
    ],
    audience: 'driver',
  },
];

const NEWS_ES: HelpNews[] = [
  {
    date: '2026-12-20',
    title: 'Boletos compartidos y consulta de reserva',
    text: 'Los pasajeros pueden compartir sus boletos por WhatsApp o correo y consultar su reserva con el código y su documento, sin cuenta.',
  },
  {
    date: '2026-12',
    title: 'Ubicación del pasajero en los taxis',
    text: 'Si el pasajero lo permite, el conductor ve dónde está al aceptar el viaje.',
    audience: 'driver',
  },
  {
    date: '2026-12',
    title: 'Reventa de puestos por tramo',
    text: 'Un puesto que se libera a mitad de ruta puede venderse otra vez para el tramo restante.',
    audience: 'organization',
  },
];

/** The WhatsApp text that starts a suggestion for the platform (ADR-171). */
export const HELP_SUGGESTION_MESSAGE =
  'Hola, tengo una sugerencia para mejorar la plataforma VTP: ';

const everyoneAtWork: HelpAudience[] = ['organization', 'driver'];

/** The built-in Spanish content, plus the passenger entries in the three languages. */
export const HELP_DEFAULTS: HelpEntryDraft[] = [
  ...FAQ_ES.map((item): HelpEntryDraft => ({
    kind: 'faq',
    audiences: item.audience ? [item.audience] : everyoneAtWork,
    published: true,
    date: null,
    content: { es: { title: item.question, body: item.answer } },
  })),
  ...GUIDES_ES.map((guide): HelpEntryDraft => ({
    kind: 'guide',
    audiences: guide.audience ? [guide.audience] : everyoneAtWork,
    published: true,
    date: null,
    content: { es: { title: guide.title, body: guide.steps.join('\n') } },
  })),
  ...NEWS_ES.map((news): HelpEntryDraft => ({
    kind: 'news',
    audiences: news.audience ? [news.audience] : everyoneAtWork,
    published: true,
    date: news.date,
    content: { es: { title: news.title, body: news.text } },
  })),
  {
    kind: 'faq',
    audiences: ['passenger'],
    published: true,
    date: null,
    content: {
      es: {
        title: '¿Cómo pago mi reserva?',
        body: 'Al reservar eliges un método de pago de los que acepta la empresa. Si pagas con transferencia o pago móvil, reporta tu referencia: la empresa la confirma y tus boletos aparecen.',
      },
      en: {
        title: 'How do I pay for my booking?',
        body: 'When you book you choose one of the payment methods the company accepts. If you pay by transfer or mobile payment, report your reference: the company confirms it and your tickets appear.',
      },
      'pt-BR': {
        title: 'Como pago minha reserva?',
        body: 'Ao reservar, você escolhe um dos métodos de pagamento que a empresa aceita. Se pagar por transferência ou pagamento móvel, informe sua referência: a empresa confirma e suas passagens aparecem.',
      },
    },
  },
  {
    kind: 'faq',
    audiences: ['passenger'],
    published: true,
    date: null,
    content: {
      es: {
        title: '¿Puedo cancelar y recuperar mi dinero?',
        body: 'Sí. La política de cada salida (cuánto se devuelve según la anticipación) se muestra antes de pagar y en tu reserva. El cargo por servicio se devuelve en la misma proporción que el pasaje.',
      },
      en: {
        title: 'Can I cancel and get my money back?',
        body: 'Yes. Each departure’s policy (how much is refunded depending on how early you cancel) is shown before you pay and in your booking. The service fee is refunded in the same proportion as the fare.',
      },
      'pt-BR': {
        title: 'Posso cancelar e receber meu dinheiro?',
        body: 'Sim. A política de cada saída (quanto é devolvido conforme a antecedência) aparece antes de pagar e na sua reserva. A taxa de serviço é devolvida na mesma proporção que a passagem.',
      },
    },
  },
  {
    kind: 'faq',
    audiences: ['passenger'],
    published: true,
    date: null,
    content: {
      es: {
        title: 'Perdí mi teléfono o no tengo señal, ¿cómo muestro mi boleto?',
        body: 'Los boletos pagados quedan guardados en tu teléfono y se ven sin señal. Si cambiaste de teléfono, usa «Consultar una reserva» con el código y el documento de un pasajero, o pide que te enviemos el enlace por correo.',
      },
      en: {
        title: 'I lost my phone or have no signal: how do I show my ticket?',
        body: 'Paid tickets are saved on your phone and work without signal. If you changed phones, use “Look up a booking” with the code and a passenger’s ID number, or have the link e-mailed to you.',
      },
      'pt-BR': {
        title: 'Perdi meu celular ou estou sem sinal: como mostro minha passagem?',
        body: 'As passagens pagas ficam salvas no seu celular e funcionam sem sinal. Se trocou de celular, use «Consultar uma reserva» com o código e o documento de um passageiro, ou peça o link por e-mail.',
      },
    },
  },
  {
    kind: 'faq',
    audiences: ['passenger'],
    published: true,
    date: null,
    content: {
      es: {
        title: '¿Cómo funciona el taxi o la moto?',
        body: 'Pides el viaje y se lo ofrecemos a los conductores cercanos; se queda con el primero que lo acepta. Puedes compartir tu viaje con tu familia y calificar al conductor al terminar.',
      },
      en: {
        title: 'How do taxis and motorbike rides work?',
        body: 'You request the ride and we offer it to nearby drivers; the first one to accept gets it. You can share your trip with family and rate the driver when it ends.',
      },
      'pt-BR': {
        title: 'Como funcionam o táxi e a moto?',
        body: 'Você pede a corrida e a oferecemos aos motoristas próximos; fica com o primeiro que aceitar. Você pode compartilhar a viagem com a família e avaliar o motorista no fim.',
      },
    },
  },
  {
    kind: 'guide',
    audiences: ['passenger'],
    published: true,
    date: null,
    content: {
      es: {
        title: 'Reservar tu primer boleto',
        body: 'Busca tu origen, destino y fecha.\nElige la salida y tus puestos.\nEscribe los datos de cada pasajero.\nPaga y, cuando la empresa lo confirme, tus boletos aparecen con su QR.\nMuéstralo al abordar.',
      },
      en: {
        title: 'Book your first ticket',
        body: 'Search your origin, destination and date.\nPick the departure and your seats.\nEnter each passenger’s details.\nPay, and once the company confirms, your tickets appear with their QR.\nShow it when boarding.',
      },
      'pt-BR': {
        title: 'Reservar sua primeira passagem',
        body: 'Busque origem, destino e data.\nEscolha a saída e seus assentos.\nDigite os dados de cada passageiro.\nPague e, quando a empresa confirmar, suas passagens aparecem com o QR.\nMostre-o ao embarcar.',
      },
    },
  },
  {
    kind: 'news',
    audiences: ['passenger'],
    published: true,
    date: '2026-12-20',
    content: {
      es: {
        title: 'Comparte tus boletos',
        body: 'Ahora puedes compartir tus boletos por WhatsApp o enviarlos por correo, y consultar una reserva sin cuenta.',
      },
      en: {
        title: 'Share your tickets',
        body: 'You can now share your tickets by WhatsApp or e-mail them, and look up a booking without an account.',
      },
      'pt-BR': {
        title: 'Compartilhe suas passagens',
        body: 'Agora você pode compartilhar suas passagens por WhatsApp ou enviá-las por e-mail, e consultar uma reserva sem conta.',
      },
    },
  },
];
