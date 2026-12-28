import type { Locale } from '../i18n/locales.js';

/**
 * Notifications (ADR-026): push through the Expo push service to the apps, plus e-mail. Texts
 * live in `NOTIFICATION_MESSAGES`.
 */

/** Which app a device token belongs to; operators' notices only go to the transport app. */
export const PUSH_APPS = ['passenger', 'transport'] as const;
export type PushApp = (typeof PUSH_APPS)[number];

export const PUSH_PLATFORMS = ['ios', 'android', 'web'] as const;
export type PushPlatform = (typeof PUSH_PLATFORMS)[number];

/** Expo push tokens look like `ExponentPushToken[xxxxxxxx]` (or `ExpoPushToken[…]`). */
export const EXPO_PUSH_TOKEN_PATTERN = /^Expo(nent)?PushToken\[[A-Za-z0-9_-]{8,}\]$/;

/** `POST /me/push-devices` — registers (or moves to the caller) one device token. */
export interface RegisterPushDeviceRequest {
  token: string;
  app: PushApp;
  platform: PushPlatform;
  /** Language the notifications are written in for this person. */
  locale: Locale;
}

/** `DELETE /me/push-devices` — on sign-out, so the device stops getting this person's notices. */
export interface UnregisterPushDeviceRequest {
  token: string;
}

export const NOTIFICATION_KINDS = [
  'payment_confirmed',
  'booking_cancelled',
  'refund_sent',
  'trip_reminder',
  'trip_filled',
  'trip_delayed',
  'trip_assigned',
  'taxi_accepted',
  'taxi_requested',
  'organization_reviewed',
  'application_reviewed',
  'application_decided',
  'invitation_received',
  'payment_rejected',
  'departure_cancelled',
  'trip_pack_activated',
  'trip_pack_expiring',
  'trip_pack_extended',
  'document_expiring',
  'document_renewal_reviewed',
  'safety_alert',
  'ride_checkin',
  'driver_quality',
  'commission_changed',
  'setting_scheduled',
  'payout_sent',
  'debt_payment',
  'driver_at_stop',
  'booking_moved',
  'service_suspended',
  'service_resumed',
  'departure_available',
  'maintenance_due',
  'taxi_driver_released',
  'taxi_no_show',
  'taxi_expired',
  'taxi_no_driver',
  'taxi_driver_announced',
  'taxi_picked_up',
  'taxi_cancelled',
  'trip_departed',
  'trip_arrived',
  'taxi_completed',
  'terminal_link_changed',
  'referral_reward',
  'road_report_verified',
  'vehicle_unavailable',
  'profitability_weekly',
  'expense_duplicate',
  'driver_balance_owed',
  'goals_weekly',
  'driver_level_changed',
  'advance_requested',
  'advance_update',
  'stop_proposal_decided',
  'connection_at_risk',
  'problem_report_answered',
  'problem_report_received',
  'departure_released',
  'support_replied',
  'support_request_received',
  'help_news',
  'tourism_confirmed',
  'tourism_cancelled',
  'tourism_review_reply',
] as const;
export type NotificationKind = (typeof NOTIFICATION_KINDS)[number];

/**
 * Notice preferences (ADR-158): people turn off a whole group of notices, by channel. Notices
 * about security, their organization or account status and legal changes (`null`) always arrive.
 * Telegram follows the push choice.
 */
export const NOTIFICATION_CATEGORIES = [
  'bookings',
  'reminders',
  'taxi',
  'rewards',
  'work',
  'money',
  'documents',
  'quality',
] as const;
export type NotificationCategory = (typeof NOTIFICATION_CATEGORIES)[number];

/** The app each group is shown in. */
export const NOTIFICATION_CATEGORY_APPS: Record<NotificationCategory, PushApp> = {
  bookings: 'passenger',
  reminders: 'passenger',
  taxi: 'passenger',
  rewards: 'passenger',
  work: 'transport',
  money: 'transport',
  documents: 'transport',
  quality: 'transport',
};

/** Which group a notice belongs to; `null` cannot be turned off. A new kind must choose. */
export const NOTIFICATION_KIND_CATEGORY: Record<NotificationKind, NotificationCategory | null> = {
  payment_confirmed: 'bookings',
  booking_cancelled: 'bookings',
  refund_sent: 'bookings',
  payment_rejected: 'bookings',
  departure_cancelled: 'bookings',
  booking_moved: 'bookings',
  trip_delayed: 'bookings',
  trip_departed: 'bookings',
  trip_arrived: 'bookings',
  trip_reminder: 'reminders',
  trip_pack_expiring: 'reminders',
  trip_pack_extended: 'rewards',
  taxi_accepted: 'taxi',
  taxi_driver_released: 'taxi',
  taxi_no_show: 'taxi',
  taxi_expired: 'taxi',
  taxi_no_driver: 'taxi',
  taxi_driver_announced: 'taxi',
  taxi_picked_up: 'taxi',
  taxi_cancelled: 'work',
  taxi_completed: 'taxi',
  driver_at_stop: 'taxi',
  trip_pack_activated: 'rewards',
  referral_reward: 'rewards',
  road_report_verified: 'rewards',
  trip_assigned: 'work',
  taxi_requested: 'work',
  trip_filled: 'work',
  terminal_link_changed: 'work',
  vehicle_unavailable: 'work',
  profitability_weekly: 'money',
  expense_duplicate: 'money',
  driver_balance_owed: 'money',
  goals_weekly: 'money',
  driver_level_changed: 'quality',
  advance_requested: 'money',
  advance_update: 'money',
  stop_proposal_decided: 'work',
  connection_at_risk: 'bookings',
  problem_report_answered: 'bookings',
  problem_report_received: 'work',
  // An answer from VTP support always arrives: it is the reply to something the person asked.
  support_replied: null,
  // Told to the support team when a person writes and nobody is on it yet: they can turn it off.
  support_request_received: 'work',
  // A piece of news from VTP: «Premios y novedades», which people can turn off.
  help_news: 'rewards',
  tourism_confirmed: null,
  tourism_cancelled: null,
  tourism_review_reply: null,
  departure_released: 'work',
  maintenance_due: 'work',
  payout_sent: 'money',
  debt_payment: 'money',
  document_expiring: 'documents',
  document_renewal_reviewed: 'documents',
  driver_quality: 'quality',
  organization_reviewed: null,
  application_reviewed: null,
  application_decided: null,
  invitation_received: null,
  safety_alert: null,
  ride_checkin: null,
  commission_changed: null,
  setting_scheduled: null,
  service_suspended: null,
  service_resumed: null,
  departure_available: 'bookings',
};

export const NOTIFICATION_CHANNELS = ['push', 'email'] as const;
export type NotificationChannelChoice = (typeof NOTIFICATION_CHANNELS)[number];

/** `GET /api/v1/me/notification-preferences?app=` — every group of that app, on unless turned off. */
export interface NotificationPreference {
  category: NotificationCategory;
  push: boolean;
  email: boolean;
}

/** `PUT /api/v1/me/notification-preferences` */
export interface SetNotificationPreferenceRequest {
  category: NotificationCategory;
  channel: NotificationChannelChoice;
  enabled: boolean;
}

/**
 * Quiet hours (ADR-212): in this window of the day (Venezuelan time) the phone gets the notices of
 * the groups that can be turned off without sound, so they do not wake anyone; they are still in
 * the tray and in the inbox. Safety and account-status notices (`null` group) always ring.
 * Minutes since midnight, 0–1439; the window may cross midnight (22:00 → 06:00).
 */
export interface QuietHours {
  startMinute: number;
  endMinute: number;
}

/** `GET /me/quiet-hours`: the person's window, or null when they have none. */
export type QuietHoursResponse = QuietHours | null;

/** Whether `minuteOfDay` falls inside the window (start inclusive, end exclusive; start = end is empty). */
export function inQuietHours(hours: QuietHours, minuteOfDay: number): boolean {
  const { startMinute: start, endMinute: end } = hours;
  if (start === end) return false;
  return start < end
    ? minuteOfDay >= start && minuteOfDay < end
    : minuteOfDay >= start || minuteOfDay < end;
}

/**
 * Telegram (ADR-086). A person connects a Telegram chat to their account with a one-time link
 * made in the app; then they get the same notices in Telegram and can use the bot. One chat per
 * account and app (passenger / transport).
 */

/** A connect link works this long. */
export const TELEGRAM_LINK_MINUTES = 15;

/** `GET /me/telegram?app=` */
export interface TelegramStatus {
  /** The server has the bot turned on; when false the apps hide the option. */
  enabled: boolean;
  linked: boolean;
  /** The @username of the connected Telegram account, when it has one. */
  username: string | null;
}

/** `POST /me/telegram/link` */
export interface CreateTelegramLinkRequest {
  app: PushApp;
}

/** The one-time link that opens the bot and connects the chat. */
export interface TelegramLink {
  /** `https://t.me/<bot>?start=<code>`. */
  url: string;
  expiresAt: string;
}

// --- In-app inbox (the bell in the web panels) -----------------------------------------------------

/** What a notice is about, so the screen can open it. */
export interface NoticeReference {
  key: string;
  id: string;
}

/** One notice of `GET /api/v1/me/notices`. */
export interface InboxNotice {
  id: string;
  kind: NotificationKind;
  reference: NoticeReference | null;
  createdAt: string;
  read: boolean;
  /** How many similar notices this one stands for (1 when not grouped; ADR-214). */
  count: number;
  /** The ids of every notice it stands for, newest first (this one's own id included). */
  ids: string[];
  /**
   * What it is about, as plain place names and codes (no language): "Terminal de San Félix",
   * "Casacoima → San Félix · VTP-7K3QXA". Only for the person's own bookings, rides and packs;
   * null (or absent) otherwise.
   */
  detail?: string | null;
}

/** Similar notices this close in time fold into one entry. */
export const NOTICE_GROUP_WINDOW_HOURS = 6;

/**
 * Folds similar notices of the inbox (newest first) into one entry with a count (ADR-214): the
 * same kind, the same read state and within `NOTICE_GROUP_WINDOW_HOURS` of the group's newest.
 * Notices that cannot be turned off (safety, account status…) are never folded: each one matters.
 */
export function groupInboxNotices(items: InboxNotice[]): InboxNotice[] {
  const windowMs = NOTICE_GROUP_WINDOW_HOURS * 3_600_000;
  const out: InboxNotice[] = [];
  const open = new Map<string, InboxNotice>();
  for (const item of items) {
    const key = `${item.kind}:${item.read ? 'r' : 'u'}`;
    const group = open.get(key);
    if (
      group &&
      NOTIFICATION_KIND_CATEGORY[item.kind] !== null &&
      Date.parse(group.createdAt) - Date.parse(item.createdAt) <= windowMs
    ) {
      group.count += item.count;
      group.ids.push(...item.ids);
      continue;
    }
    const entry = { ...item, ids: [...item.ids] };
    open.set(key, entry);
    out.push(entry);
  }
  return out;
}

export interface InboxResponse {
  /** Unread notices in total (the list below holds the latest ones). */
  unread: number;
  items: InboxNotice[];
  /** There are older notices than the ones listed (the screen offers «ver más»). */
  hasMore?: boolean;
}

/**
 * Screens a notice opens that are not a record of its own (ADR-343): the `screen` reference holds
 * one of these as its id. A closed list, so a notice never carries a path.
 */
export const NOTICE_SCREENS = ['reconciliation', 'admin-payments', 'admin-support'] as const;
export type NoticeScreen = (typeof NOTICE_SCREENS)[number];

/** The headline of each kind of notice, in Spanish (the web panels are Spanish; no personal data). */
export const NOTICE_TITLES: Record<NotificationKind, string> = {
  payment_confirmed: 'Pago confirmado: tu reserva está lista',
  booking_cancelled: 'Tu reserva fue cancelada',
  refund_sent: 'Te enviamos un reembolso',
  payment_rejected: 'No pudimos verificar tu pago',
  departure_cancelled: 'La empresa canceló tu salida',
  booking_moved: 'Cambiaron tu reserva a otra salida',
  trip_delayed: 'Tu viaje saldrá con retraso',
  trip_departed: 'Tu viaje salió',
  trip_arrived: 'Llegaste a tu destino',
  departure_available: 'Hay lugar en una salida que esperabas',
  trip_reminder: 'Recordatorio: tu viaje es pronto',
  trip_pack_expiring: 'Tu paquete de viajes está por vencer',
  trip_pack_extended: 'Ampliamos la vigencia de tu paquete',
  taxi_accepted: 'Aceptaron tu taxi',
  taxi_driver_released: 'El conductor soltó tu carrera: buscamos otro',
  taxi_no_show: 'Tu carrera se marcó como ausente',
  taxi_expired: 'Nadie aceptó tu taxi a tiempo',
  taxi_no_driver: 'Todavía nadie toma tu taxi',
  taxi_driver_announced: 'Un conductor saldrá en tu tramo',
  taxi_picked_up: 'Ya vas en el taxi',
  taxi_cancelled: 'Cancelaron una carrera',
  taxi_completed: 'Terminó tu carrera',
  driver_at_stop: 'Tu carro llegó a la parada',
  trip_pack_activated: 'Activamos tu paquete de viajes',
  referral_reward: 'Ganaste un premio por invitar',
  road_report_verified: 'Verificaron tu reporte de la vía',
  trip_assigned: 'Te asignaron un viaje',
  taxi_requested: 'Hay una carrera nueva para ti',
  trip_filled: 'Se llenó una de tus salidas',
  terminal_link_changed: 'Cambió tu vínculo con un terminal',
  vehicle_unavailable: 'Un vehículo quedó no disponible',
  profitability_weekly: 'Rutas que perdieron dinero esta semana',
  expense_duplicate: 'Un gasto de la unidad puede estar repetido',
  driver_balance_owed: 'Un conductor debe saldo a la empresa',
  goals_weekly: 'Metas de la plataforma por revisar',
  driver_level_changed: 'Cambió tu nivel de conductor',
  advance_requested: 'Adelanto por revisar',
  advance_update: 'Tu adelanto',
  stop_proposal_decided: 'Respondimos tu localidad',
  connection_at_risk: 'Tu conexión puede fallar',
  problem_report_answered: 'La empresa respondió tu incidencia',
  problem_report_received: 'Un pasajero reportó un problema',
  support_replied: 'Soporte respondió tu solicitud',
  support_request_received: 'Una persona escribió a soporte',
  help_news: 'Novedad en VTP',
  tourism_confirmed: 'Reserva de turismo confirmada',
  tourism_cancelled: 'Reserva de turismo cancelada',
  tourism_review_reply: 'Respondieron tu opinión',
  departure_released: 'Un conductor devolvió una salida con pasajeros',
  maintenance_due: 'Toca un mantenimiento del vehículo',
  payout_sent: 'Te enviamos un pago',
  debt_payment: 'Novedad en tus pagos o deudas',
  document_expiring: 'Un documento está por vencer',
  document_renewal_reviewed: 'Revisaron la renovación de tu documento',
  driver_quality: 'Novedad en tu calificación y nivel',
  organization_reviewed: 'Revisaron tu organización',
  application_reviewed: 'Revisaron tu solicitud',
  application_decided: 'Decidieron tu solicitud',
  invitation_received: 'Recibiste una invitación',
  safety_alert: 'Aviso de seguridad',
  ride_checkin: '¿Todo bien en tu viaje?',
  commission_changed: 'Cambió la comisión de tu organización',
  setting_scheduled: 'Programaron un cambio en la plataforma',
  service_suspended: 'Suspendieron un servicio',
  service_resumed: 'Se reanudó un servicio',
};

/** The kinds a person sees in one app: its own groups plus the ones that always arrive. */
export function noticeKindsForApp(app: PushApp): NotificationKind[] {
  return NOTIFICATION_KINDS.filter((kind) => {
    const category = NOTIFICATION_KIND_CATEGORY[kind];
    return category === null || NOTIFICATION_CATEGORY_APPS[category] === app;
  });
}

/** The headline of each kind of notice in English and Brazilian Portuguese (passengers' app). */
const NOTICE_TITLES_OTHER: Record<Exclude<Locale, 'es'>, Record<NotificationKind, string>> = {
  en: {
    payment_confirmed: 'Payment confirmed: your booking is ready',
    booking_cancelled: 'Your booking was cancelled',
    refund_sent: 'We sent you a refund',
    payment_rejected: "We couldn't verify your payment",
    departure_cancelled: 'The company cancelled your departure',
    booking_moved: 'Your booking moved to another departure',
    trip_delayed: 'Your trip will leave late',
    trip_departed: 'Your trip has left',
    trip_arrived: 'You arrived at your destination',
    departure_available: 'A seat opened on a departure you were waiting for',
    trip_reminder: 'Reminder: your trip is soon',
    trip_pack_expiring: 'Your trip pack is about to expire',
    trip_pack_extended: 'We extended your trip pack',
    taxi_accepted: 'Your taxi was accepted',
    taxi_driver_released: 'The driver dropped your ride: we are looking for another',
    taxi_no_show: 'Your ride was marked as a no-show',
    taxi_expired: 'Nobody accepted your taxi in time',
    taxi_no_driver: 'Nobody has taken your taxi yet',
    taxi_driver_announced: 'A driver will go on your stretch',
    taxi_picked_up: "You're on your way in the taxi",
    taxi_cancelled: 'A ride was cancelled',
    taxi_completed: 'Your ride is over',
    driver_at_stop: 'Your car reached the stop',
    trip_pack_activated: 'We activated your trip pack',
    referral_reward: 'You earned a reward for inviting',
    road_report_verified: 'Your road report was verified',
    trip_assigned: 'You were assigned a trip',
    taxi_requested: 'There is a new ride for you',
    trip_filled: 'One of your departures is full',
    terminal_link_changed: 'Your link with a terminal changed',
    vehicle_unavailable: 'A vehicle became unavailable',
    departure_released: 'A driver gave back a departure with passengers',
    profitability_weekly: 'Routes that lost money this week',
    expense_duplicate: 'A vehicle cost may be counted twice',
    driver_balance_owed: 'A driver owes the company a balance',
    goals_weekly: 'Platform goals to review',
    driver_level_changed: 'Your driver level changed',
    advance_requested: 'Advance to review',
    advance_update: 'Your advance',
    stop_proposal_decided: 'We answered your locality',
    connection_at_risk: 'Your connection may fail',
    problem_report_answered: 'The company answered your report',
    problem_report_received: 'A passenger reported a problem',
    support_replied: 'Support answered your request',
    support_request_received: 'Someone wrote to support',
    help_news: 'News from VTP',
    tourism_confirmed: 'Tourism booking confirmed',
    tourism_cancelled: 'Tourism booking cancelled',
    tourism_review_reply: 'Someone replied to your review',
    maintenance_due: 'Vehicle maintenance is due',
    payout_sent: 'We sent you a payment',
    debt_payment: 'News about your payments or debts',
    document_expiring: 'A document is about to expire',
    document_renewal_reviewed: 'Your document renewal was reviewed',
    driver_quality: 'News about your rating and level',
    organization_reviewed: 'Your organization was reviewed',
    application_reviewed: 'Your application was reviewed',
    application_decided: 'Your application was decided',
    invitation_received: 'You received an invitation',
    safety_alert: 'Safety alert',
    ride_checkin: 'Is everything OK on your ride?',
    commission_changed: "Your organization's commission changed",
    setting_scheduled: 'A platform change was scheduled',
    service_suspended: 'A service was suspended',
    service_resumed: 'A service resumed',
  },
  'pt-BR': {
    payment_confirmed: 'Pagamento confirmado: sua reserva está pronta',
    booking_cancelled: 'Sua reserva foi cancelada',
    refund_sent: 'Enviamos um reembolso',
    payment_rejected: 'Não conseguimos verificar seu pagamento',
    departure_cancelled: 'A empresa cancelou sua saída',
    booking_moved: 'Sua reserva foi movida para outra saída',
    trip_delayed: 'Sua viagem vai sair atrasada',
    trip_departed: 'Sua viagem saiu',
    trip_arrived: 'Você chegou ao destino',
    departure_available: 'Abriu um lugar numa saída que você esperava',
    trip_reminder: 'Lembrete: sua viagem é em breve',
    trip_pack_expiring: 'Seu pacote de viagens está para vencer',
    trip_pack_extended: 'Estendemos a validade do seu pacote',
    taxi_accepted: 'Aceitaram seu táxi',
    taxi_driver_released: 'O motorista largou sua corrida: procuramos outro',
    taxi_no_show: 'Sua corrida foi marcada como ausente',
    taxi_expired: 'Ninguém aceitou seu táxi a tempo',
    taxi_no_driver: 'Ninguém aceitou seu táxi ainda',
    taxi_driver_announced: 'Um motorista vai fazer o seu trecho',
    taxi_picked_up: 'Você já está no táxi',
    taxi_cancelled: 'Cancelaram uma corrida',
    taxi_completed: 'Sua corrida terminou',
    driver_at_stop: 'Seu carro chegou à parada',
    trip_pack_activated: 'Ativamos seu pacote de viagens',
    referral_reward: 'Você ganhou um prêmio por convidar',
    road_report_verified: 'Verificaram seu relato da via',
    trip_assigned: 'Atribuíram uma viagem a você',
    taxi_requested: 'Há uma corrida nova para você',
    trip_filled: 'Uma das suas saídas lotou',
    terminal_link_changed: 'Seu vínculo com um terminal mudou',
    vehicle_unavailable: 'Um veículo ficou indisponível',
    departure_released: 'Um motorista devolveu uma saída com passageiros',
    profitability_weekly: 'Rotas que perderam dinheiro esta semana',
    expense_duplicate: 'Um custo do veículo pode estar repetido',
    driver_balance_owed: 'Um motorista deve saldo à empresa',
    goals_weekly: 'Metas da plataforma para revisar',
    driver_level_changed: 'Seu nível de motorista mudou',
    advance_requested: 'Adiantamento para revisar',
    advance_update: 'Seu adiantamento',
    stop_proposal_decided: 'Respondemos sua localidade',
    connection_at_risk: 'Sua conexão pode falhar',
    problem_report_answered: 'A empresa respondeu seu relato',
    problem_report_received: 'Um passageiro relatou um problema',
    support_replied: 'O suporte respondeu à sua solicitação',
    support_request_received: 'Alguém escreveu ao suporte',
    help_news: 'Novidade na VTP',
    tourism_confirmed: 'Reserva de turismo confirmada',
    tourism_cancelled: 'Reserva de turismo cancelada',
    tourism_review_reply: 'Responderam à sua avaliação',
    maintenance_due: 'Está na hora de uma manutenção do veículo',
    payout_sent: 'Enviamos um pagamento a você',
    debt_payment: 'Novidade nos seus pagamentos ou dívidas',
    document_expiring: 'Um documento está para vencer',
    document_renewal_reviewed: 'Revisaram a renovação do seu documento',
    driver_quality: 'Novidade na sua avaliação e nível',
    organization_reviewed: 'Revisaram sua organização',
    application_reviewed: 'Revisaram sua solicitação',
    application_decided: 'Decidiram sua solicitação',
    invitation_received: 'Você recebeu um convite',
    safety_alert: 'Alerta de segurança',
    ride_checkin: 'Está tudo bem na sua corrida?',
    commission_changed: 'A comissão da sua organização mudou',
    setting_scheduled: 'Programaram uma mudança na plataforma',
    service_suspended: 'Suspenderam um serviço',
    service_resumed: 'Um serviço foi retomado',
  },
};

/** The headline of a kind of notice in the person's language (Spanish is `NOTICE_TITLES`). */
export function noticeTitle(kind: NotificationKind, locale: Locale): string {
  return locale === 'es' ? NOTICE_TITLES[kind] : NOTICE_TITLES_OTHER[locale][kind];
}

// --- Delivery status for support (ADR-216) -----------------------------------------------------

export const DELIVERY_STATUSES = ['sent', 'failed'] as const;
export const DELIVERY_CHANNELS = ['push', 'email', 'telegram'] as const;

/** One delivery attempt of the log, as support sees it. No message text is stored or shown. */
export interface DeliveryRecord {
  id: string;
  userId: string;
  email: string | null;
  kind: NotificationKind;
  channel: (typeof DELIVERY_CHANNELS)[number];
  status: (typeof DELIVERY_STATUSES)[number];
  reference: string | null;
  error: string | null;
  createdAt: string;
}

/** A notice still waiting to be delivered, or one that gave up. */
export interface PendingNotice {
  id: string;
  kind: NotificationKind | null;
  /** How many people it is for. */
  recipients: number;
  status: 'pending' | 'dead';
  attempts: number;
  nextAttemptAt: string;
  lastError: string | null;
  createdAt: string;
}

/** `GET /admin/notification-delivery` */
export interface DeliveryOverview {
  /** The last 24 hours, by status. */
  last24h: { sent: number; failed: number };
  pending: number;
  dead: number;
  /** Waiting or given-up notices, the ones that need a look first. */
  queue: PendingNotice[];
  records: DeliveryRecord[];
}
