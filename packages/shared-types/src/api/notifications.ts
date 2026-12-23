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
  'document_expiring',
  'document_renewal_reviewed',
  'safety_alert',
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
  'connection_at_risk',
  'problem_report_answered',
  'departure_released',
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
  taxi_accepted: 'taxi',
  taxi_driver_released: 'taxi',
  taxi_no_show: 'taxi',
  taxi_expired: 'taxi',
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
  connection_at_risk: 'bookings',
  problem_report_answered: 'bookings',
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
}

export interface InboxResponse {
  /** Unread notices in total (the list below holds the latest ones). */
  unread: number;
  items: InboxNotice[];
}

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
  taxi_accepted: 'Aceptaron tu taxi',
  taxi_driver_released: 'El conductor soltó tu carrera: buscamos otro',
  taxi_no_show: 'Tu carrera se marcó como ausente',
  taxi_expired: 'Nadie aceptó tu taxi a tiempo',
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
  connection_at_risk: 'Tu conexión puede fallar',
  problem_report_answered: 'La empresa respondió tu incidencia',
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
  commission_changed: 'Cambió la comisión de tu organización',
  setting_scheduled: 'Programaron un cambio en la plataforma',
  service_suspended: 'Suspendieron un servicio',
  service_resumed: 'Se reanudó un servicio',
};
