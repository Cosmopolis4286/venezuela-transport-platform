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
  'maintenance_due',
  'taxi_driver_released',
  'taxi_no_show',
  'trip_departed',
  'taxi_completed',
  'terminal_link_changed',
  'referral_reward',
  'road_report_verified',
  'vehicle_unavailable',
] as const;
export type NotificationKind = (typeof NOTIFICATION_KINDS)[number];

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
