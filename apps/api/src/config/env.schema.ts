import { z } from 'zod';
import { normalizeWhatsapp } from '@vtp/shared-types';

const booleanString = z
  .enum(['true', 'false', '1', '0', ''])
  .transform((value) => value === 'true' || value === '1');

/**
 * An optional choice where an empty value (`MAIL_DELIVERY=` as in `.env.example`) means "not
 * set", so a fresh `pnpm env:init` boots with the defaults instead of failing validation.
 */
const optionalChoice = <T extends readonly [string, ...string[]]>(values: T) =>
  z.preprocess((value) => (value === '' ? undefined : value), z.enum(values).optional());

const optionalBoolean = (defaultValue: boolean) =>
  booleanString.optional().transform((value) => value ?? defaultValue);

/**
 * Database connection settings alone. Tools that only touch the database (migrations, CLI
 * scripts) validate just these, so they do not need the API's secrets.
 */
const databaseEnvShape = {
  DATABASE_HOST: z.string().min(1),
  DATABASE_PORT: z.coerce.number().int().min(1).max(65535).default(5432),
  DATABASE_NAME: z.string().min(1),
  DATABASE_USER: z.string().min(1),
  DATABASE_PASSWORD: z.string().min(1),
  DATABASE_SSL: optionalBoolean(false),
  DATABASE_POOL_MAX: z.coerce.number().int().min(1).max(100).default(10),
  /** A query running longer is cancelled by PostgreSQL, so one bad query cannot hold the pool. */
  DATABASE_STATEMENT_TIMEOUT_MS: z.coerce.number().int().min(1000).max(600_000).default(30_000),
};

export const databaseEnvSchema = z.object(databaseEnvShape);
export type DatabaseEnv = z.output<typeof databaseEnvSchema>;

export const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    /** Reported by the health endpoint. Set to the release tag or git SHA when deploying. */
    APP_VERSION: z.string().min(1).default('0.0.0-dev'),
    API_HOST: z.string().min(1).default('127.0.0.1'),
    API_PORT: z.coerce.number().int().min(1).max(65535).default(4000),
    CORS_ORIGINS: z
      .string()
      .default('')
      .transform((value) =>
        value
          .split(',')
          .map((origin) => origin.trim())
          .filter(Boolean),
      )
      .pipe(z.array(z.union([z.url(), z.literal('*')]))),
    /** Reverse-proxy hops to trust for client IPs (X-Forwarded-For). 0 = no proxy. */
    API_TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(5).default(0),
    /** Global rate limit per client IP: at most RATE_LIMIT_MAX requests per window. */
    RATE_LIMIT_TTL_SECONDS: z.coerce.number().int().min(1).max(3600).default(60),
    RATE_LIMIT_MAX: z.coerce.number().int().min(1).max(100_000).default(120),
    /** Same window, for requests with a session token: many phones can share one IP (a terminal's wifi). */
    RATE_LIMIT_SIGNED_MAX: z.coerce.number().int().min(1).max(1_000_000).default(1200),
    LOG_LEVEL: z
      .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
      .default('info'),
    SWAGGER_ENABLED: booleanString.optional(),

    ...databaseEnvShape,

    /** HMAC key for session-token and OTP hashes. Rotating it signs every user out. */
    AUTH_SECRET: z.string().min(32, 'Must be at least 32 characters'),
    AUTH_ACCESS_TOKEN_TTL_MINUTES: z.coerce.number().int().min(1).max(60).default(15),
    AUTH_REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().min(1).max(90).default(30),
    /** Per-IP limit for login, registration and OTP endpoints, per minute. */
    AUTH_RATE_LIMIT_MAX: z.coerce.number().int().min(1).max(10_000).default(10),
    /**
     * How one-time codes are delivered. `console` prints them to the log (development only);
     * `email` sends e-mail codes through the mailer (SMS / WhatsApp codes are unavailable).
     */
    OTP_DELIVERY: z.enum(['console', 'email', 'disabled']).default('console'),

    /**
     * How e-mail is sent. `console` logs it (development only), `smtp` uses the SMTP_* server
     * (Mailpit in development), `disabled` sends nothing. Default: console outside production,
     * disabled in production.
     */
    MAIL_DELIVERY: optionalChoice(['console', 'smtp', 'disabled'] as const),
    SMTP_HOST: z.string().default(''),
    SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(587),
    /** true for implicit TLS (port 465); false upgrades with STARTTLS when the server offers it. */
    SMTP_SECURE: optionalBoolean(false),
    SMTP_USER: z.string().default(''),
    /** Secret. Server-side only. */
    SMTP_PASSWORD: z.string().default(''),
    MAIL_FROM: z.string().default('VTP <no-reply@localhost>'),
    /** Optional. Receives an e-mail when the API answers with an unexpected error (throttled). */
    ALERT_EMAIL: z
      .union([z.email(), z.literal('')])
      .optional()
      .transform((value) => value || undefined),

    /**
     * How push notifications are sent. `console` logs them (development), `expo` uses the Expo
     * push service, `disabled` sends nothing. Default: console outside production, else disabled.
     */
    PUSH_DELIVERY: optionalChoice(['console', 'expo', 'disabled'] as const),
    /** Optional. Expo access token when "enhanced push security" is on. Secret. */
    EXPO_ACCESS_TOKEN: z.string().default(''),
    /** Hours before boarding when passengers get a trip reminder (0 turns reminders off). */
    TRIP_REMINDER_HOURS: z.coerce.number().int().min(0).max(48).default(3),
    OTP_TTL_MINUTES: z.coerce.number().int().min(1).max(30).default(5),
    OTP_MAX_ATTEMPTS: z.coerce.number().int().min(1).max(10).default(5),
    OTP_RESEND_SECONDS: z.coerce.number().int().min(0).max(600).default(60),
    OTP_MAX_PER_HOUR: z.coerce.number().int().min(1).max(100).default(5),
    /** Codes one IP address may ask for per hour, whatever the destination (mobile IPs are shared). */
    OTP_MAX_PER_IP_HOUR: z.coerce.number().int().min(1).max(100_000).default(30),
    /** Wrong passwords per e-mail before sign-in waits, whatever the IP, within the lock window. */
    LOGIN_MAX_FAILURES: z.coerce.number().int().min(3).max(100).default(10),
    LOGIN_LOCK_MINUTES: z.coerce.number().int().min(1).max(1440).default(15),
    /** Cloudflare Turnstile secret: after `LOGIN_CAPTCHA_AFTER_FAILURES` wrong passwords the sign-in asks for it. Empty: off. */
    TURNSTILE_SECRET_KEY: z.string().max(200).default(''),
    LOGIN_CAPTCHA_AFTER_FAILURES: z.coerce.number().int().min(1).max(50).default(3),
    /** 32 random bytes in base64 (`openssl rand -base64 32`) that encrypt two-step secrets; empty: off. */
    MFA_ENCRYPTION_KEY: z
      .string()
      .regex(/^[A-Za-z0-9+/]{43}=$/, 'Must be 32 bytes in base64')
      .or(z.literal(''))
      .default(''),
    /** Platform staff (any platform role) must turn on two-step verification before using the API (ADR-366); needs `MFA_ENCRYPTION_KEY`. */
    MFA_REQUIRED_FOR_STAFF: optionalBoolean(false),
    /** Passkeys: the site's domain (`vtp.example`, no scheme). Empty: `localhost` outside production, off in production. */
    WEBAUTHN_RP_ID: z.string().max(253).default(''),
    WEBAUTHN_RP_NAME: z.string().min(1).max(80).default('VTP'),
    /** Passkeys: the web origins allowed to use them, comma-separated (`https://vtp.example`). */
    WEBAUTHN_ORIGINS: z.string().max(1000).default(''),
    /** Refuse passwords in known data breaches (k-anonymity range API); fails open if it is down. */
    PWNED_PASSWORDS_CHECK: optionalBoolean(true),
    /** Guest sessions one IP address may open per hour. */
    GUEST_MAX_PER_IP_HOUR: z.coerce.number().int().min(1).max(100_000).default(30),

    /** Where uploaded KYC documents are stored. Only `local` exists today; see docs/architecture/onboarding.md. */
    FILE_STORAGE_DRIVER: z.enum(['local']).default('local'),
    /** Directory for the local driver. Relative paths resolve from the API's working directory. */
    FILE_STORAGE_LOCAL_DIR: z.string().min(1).default('var/uploads'),
    FILE_UPLOAD_MAX_BYTES: z.coerce.number().int().min(1024).max(52_428_800).default(10_485_760),

    /**
     * When `true`, the platform cannot approve an organization until its required documents are
     * uploaded and accepted (ADR-204). Off by default so local setups and tests work without them;
     * turn it on in production.
     */
    ORGANIZATION_DOCUMENTS_REQUIRED: optionalBoolean(false),
    /**
     * When `true`, a departure can be booked, shipped on or marked as left only after the carrier
     * confirms it (vehicle and driver assigned, then "confirm"; ADR-208). Off by default: the
     * departures of a published schedule are bookable as soon as they exist, as before.
     */
    DEPARTURE_CONFIRMATION_REQUIRED: optionalBoolean(false),

    /** How long held seats wait for payment before they are released. */
    BOOKING_HOLD_MINUTES: z.coerce.number().int().min(5).max(60).default(15),
    /**
     * Who confirms payments. `simulated` (default outside production) shows fake accounts and lets
     * the payer confirm from the app; `manual` (default in production) shows the platform's
     * receiving accounts and staff verify each reported payment (ADR-027); `disabled` turns online
     * payment off.
     */
    PAYMENT_PROVIDER: optionalChoice(['simulated', 'manual', 'disabled'] as const),
    /**
     * How the weekly automatic payouts to independent drivers go out (ADR-045). `manual` (default
     * in production): they wait as pending until finance transfers each one and types its
     * reference. `simulated` (development): marked as sent at once, without money.
     */
    PAYOUT_PROVIDER: optionalChoice(['simulated', 'manual'] as const),
    /**
     * Who numbers the platform's service-fee invoices (ADR-031). `draft`: staff issue each one in
     * the SENIAT portal and type its numbers. `digital_printer`: an authorized digital printer's
     * API (not contracted yet: issuing answers 503 until its adapter exists).
     */
    INVOICE_ISSUER: z.enum(['draft', 'digital_printer']).default('draft'),
    /**
     * Every how many hours the BCV's official rate is fetched (ADR-048): from bcv.org.ve, or
     * ve.dolarapi.com when it fails. Bolívar prices always use it, so it runs at least 3 times a
     * day (1 to 8 hours; blank means the default, never "off"). A failed run is retried within
     * 15 minutes. If both sources are down for good, an admin types the rate in Administración →
     * Facturación.
     */
    BCV_RATE_SYNC_HOURS: z.preprocess(
      (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
      z.coerce.number().int().min(1).max(8).default(6),
    ),
    /**
     * Optional. Support WhatsApp number (international, e.g. +58 412 123 4567), shown as a
     * "Write to us on WhatsApp" button in the web and the apps. Public: it is not a secret.
     */
    SUPPORT_WHATSAPP: z
      .string()
      .default('')
      .refine((value) => !value || normalizeWhatsapp(value) !== null, {
        message: 'SUPPORT_WHATSAPP must be an international number with 8 to 15 digits',
      }),
    /** Optional. Download page of the Android passenger app (APK or Google Play), https only. */
    ANDROID_APP_URL: z.union([z.url({ protocol: /^https$/ }), z.literal('')]).default(''),
    /**
     * Public address of the website (e.g. https://example.com), for links the API writes in
     * messages: WhatsApp tracking links and the app download page.
     */
    PUBLIC_WEB_URL: z.union([z.url({ protocol: /^https?$/ }), z.literal('')]).default(''),

    /**
     * Automatic WhatsApp (ADR-038): `cloud` answers the menu and sends ride notices through Meta's
     * WhatsApp Cloud API, only inside the free 24-hour window after the person's last message;
     * `console` logs them (development); `disabled` (default) does nothing.
     */
    WHATSAPP_DELIVERY: optionalChoice(['cloud', 'console', 'disabled'] as const),
    /** Meta's id of the WhatsApp number (WhatsApp Manager → API setup). Not a secret. */
    WHATSAPP_PHONE_NUMBER_ID: z.string().default(''),
    /** Permanent token of a Meta system user with whatsapp_business_messaging. Secret. */
    WHATSAPP_ACCESS_TOKEN: z.string().default(''),
    /** The Meta app's secret: checks that webhook calls come from Meta. Secret. */
    WHATSAPP_APP_SECRET: z.string().default(''),
    /** Any random text you also type in Meta's webhook setup, to confirm it. Secret. */
    WHATSAPP_VERIFY_TOKEN: z.string().default(''),
    /** Version of Meta's Graph API used to send messages. */
    WHATSAPP_GRAPH_VERSION: z
      .string()
      .regex(/^v\d+\.\d+$/)
      .default('v23.0'),

    /**
     * Telegram bot (ADR-086): `cloud` answers the bot and sends notices through the Bot API;
     * `console` logs them (development); `disabled` (default) does nothing.
     */
    TELEGRAM_DELIVERY: optionalChoice(['cloud', 'console', 'disabled'] as const),
    /** The token BotFather gives (`123456:ABC…`). Secret. */
    TELEGRAM_BOT_TOKEN: z.string().default(''),
    /** The bot's username without the @, to build the `t.me/<bot>?start=<code>` links. */
    TELEGRAM_BOT_USERNAME: z
      .string()
      .regex(/^[A-Za-z0-9_]{3,64}$/)
      .or(z.literal(''))
      .default(''),
    /** Random text sent back by Telegram in `X-Telegram-Bot-Api-Secret-Token`. Secret. */
    TELEGRAM_WEBHOOK_SECRET: z
      .string()
      .regex(/^[A-Za-z0-9_-]{16,256}$/)
      .or(z.literal(''))
      .default(''),

    REDIS_URL: z
      .union([z.url({ protocol: /^rediss?$/ }), z.literal('')])
      .optional()
      .transform((value) => value || undefined),
  })
  .superRefine((env, ctx) => {
    if (env.MAIL_DELIVERY === 'smtp' && !env.SMTP_HOST) {
      ctx.addIssue({
        code: 'custom',
        path: ['SMTP_HOST'],
        message: 'Required with MAIL_DELIVERY=smtp',
      });
    }
    const mail = env.MAIL_DELIVERY ?? (env.NODE_ENV === 'production' ? 'disabled' : 'console');
    if (env.OTP_DELIVERY === 'email' && mail === 'disabled') {
      ctx.addIssue({
        code: 'custom',
        path: ['OTP_DELIVERY'],
        message: 'E-mail codes need MAIL_DELIVERY=smtp (or console in development)',
      });
    }
    if (env.WHATSAPP_DELIVERY === 'cloud') {
      for (const key of [
        'WHATSAPP_PHONE_NUMBER_ID',
        'WHATSAPP_ACCESS_TOKEN',
        'WHATSAPP_APP_SECRET',
        'WHATSAPP_VERIFY_TOKEN',
        'PUBLIC_WEB_URL',
      ] as const) {
        if (!env[key]) {
          ctx.addIssue({
            code: 'custom',
            path: [key],
            message: 'Required with WHATSAPP_DELIVERY=cloud',
          });
        }
      }
    }
    if (env.TELEGRAM_DELIVERY === 'cloud') {
      for (const key of [
        'TELEGRAM_BOT_TOKEN',
        'TELEGRAM_BOT_USERNAME',
        'TELEGRAM_WEBHOOK_SECRET',
        'PUBLIC_WEB_URL',
      ] as const) {
        if (!env[key]) {
          ctx.addIssue({
            code: 'custom',
            path: [key],
            message: 'Required with TELEGRAM_DELIVERY=cloud',
          });
        }
      }
    }
    if (env.NODE_ENV !== 'production') return;
    if (env.TELEGRAM_DELIVERY === 'console') {
      ctx.addIssue({
        code: 'custom',
        path: ['TELEGRAM_DELIVERY'],
        message: 'console delivery writes messages to the logs; use cloud or disabled',
      });
    }
    if (env.WHATSAPP_DELIVERY === 'console') {
      ctx.addIssue({
        code: 'custom',
        path: ['WHATSAPP_DELIVERY'],
        message: 'console delivery writes messages to the logs; use cloud or disabled',
      });
    }
    for (const key of ['MAIL_DELIVERY', 'PUSH_DELIVERY'] as const) {
      if (env[key] === 'console') {
        ctx.addIssue({
          code: 'custom',
          path: [key],
          message: 'console delivery writes messages to the logs; use a real provider or disabled',
        });
      }
    }
    if (env.CORS_ORIGINS.includes('*')) {
      ctx.addIssue({
        code: 'custom',
        path: ['CORS_ORIGINS'],
        message: 'Wildcard origins are not allowed in production',
      });
    }
    if (/change-me/i.test(env.AUTH_SECRET)) {
      ctx.addIssue({
        code: 'custom',
        path: ['AUTH_SECRET'],
        message: 'Generate a unique random secret for production',
      });
    }
    if (env.OTP_DELIVERY === 'console') {
      ctx.addIssue({
        code: 'custom',
        path: ['OTP_DELIVERY'],
        message:
          'console delivery prints codes to the logs; configure a real provider or use disabled',
      });
    }
    if (env.PAYMENT_PROVIDER === 'simulated') {
      ctx.addIssue({
        code: 'custom',
        path: ['PAYMENT_PROVIDER'],
        message: 'The simulated provider confirms payments without money; use manual or disabled',
      });
    }
    if (env.PAYOUT_PROVIDER === 'simulated') {
      ctx.addIssue({
        code: 'custom',
        path: ['PAYOUT_PROVIDER'],
        message: 'The simulated provider marks payouts as sent without money; use manual',
      });
    }
    if (env.DATABASE_PASSWORD.length < 16 || /change-me/i.test(env.DATABASE_PASSWORD)) {
      ctx.addIssue({
        code: 'custom',
        path: ['DATABASE_PASSWORD'],
        message: 'Use a strong, unique password (16+ characters) in production',
      });
    }
  })
  .transform((env) => ({
    ...env,
    // Swagger defaults to on outside production and off in production.
    SWAGGER_ENABLED: env.SWAGGER_ENABLED ?? env.NODE_ENV !== 'production',
    PAYMENT_PROVIDER:
      env.PAYMENT_PROVIDER ?? (env.NODE_ENV === 'production' ? 'manual' : 'simulated'),
    PAYOUT_PROVIDER:
      env.PAYOUT_PROVIDER ?? (env.NODE_ENV === 'production' ? 'manual' : 'simulated'),
    MAIL_DELIVERY: env.MAIL_DELIVERY ?? (env.NODE_ENV === 'production' ? 'disabled' : 'console'),
    PUSH_DELIVERY: env.PUSH_DELIVERY ?? (env.NODE_ENV === 'production' ? 'disabled' : 'console'),
    WHATSAPP_DELIVERY: env.WHATSAPP_DELIVERY ?? 'disabled',
  }));

export type Env = z.output<typeof envSchema>;

/**
 * Used by ConfigModule. Throws a readable error listing every invalid variable
 * by name only — values are never echoed, so secrets do not leak into logs.
 */
export function validateEnv(raw: Record<string, unknown>): Env {
  return parseOrThrow(envSchema, raw);
}

/** Validates only the DATABASE_* variables (see databaseEnvSchema). */
export function validateDatabaseEnv(raw: Record<string, unknown>): DatabaseEnv {
  return parseOrThrow(databaseEnvSchema, raw);
}

function parseOrThrow<T extends z.ZodType>(schema: T, raw: Record<string, unknown>): z.output<T> {
  const result = schema.safeParse(raw);
  if (!result.success) {
    const problems = result.error.issues
      .map((issue) => `  - ${issue.path.join('.') || '(root)'}: ${issue.message}`)
      .join('\n');
    throw new Error(`Invalid environment configuration:\n${problems}`);
  }
  return result.data;
}
