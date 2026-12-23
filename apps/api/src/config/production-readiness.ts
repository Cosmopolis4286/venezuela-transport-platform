import type { Env } from './env.schema.js';

export interface ProductionReadiness {
  /** Things that must be fixed before opening to the public. */
  errors: string[];
  /** Things that work but leave a feature off or a risk open; the operator decides. */
  warnings: string[];
}

/**
 * What `validateEnv` cannot say because every value is individually valid: placeholders left
 * from `env.example`, and optional features still switched off. Used by `check-env` (run by
 * `deploy.sh` before it touches anything). Names only; values are never echoed.
 */
export function productionReadiness(
  raw: Record<string, string | undefined>,
  env: Env,
): ProductionReadiness {
  const errors: string[] = [];
  const warnings: string[] = [];

  for (const [key, value] of Object.entries(raw)) {
    if (typeof value === 'string' && /^REPLACE(_|$)/.test(value)) {
      errors.push(`${key}: still has the REPLACE_… placeholder`);
    }
  }
  if (env.NODE_ENV !== 'production') errors.push('NODE_ENV must be production');
  if (!env.CORS_ORIGINS.length) {
    errors.push(
      'CORS_ORIGINS: set the web origin (https://app.example.ve) or the web cannot call the API',
    );
  }
  if (env.CORS_ORIGINS.some((origin) => origin.startsWith('http://'))) {
    errors.push('CORS_ORIGINS: use https origins in production');
  }
  if (env.API_TRUST_PROXY_HOPS < 1) {
    errors.push(
      'API_TRUST_PROXY_HOPS: must be 1 behind Caddy, or every visitor shares one rate limit',
    );
  }
  if (env.SWAGGER_ENABLED) warnings.push('SWAGGER_ENABLED: the API docs are public');
  if (env.DATABASE_SSL === false && env.DATABASE_HOST !== 'postgres') {
    warnings.push(
      'DATABASE_SSL: the database is not the Compose one and the link is not encrypted',
    );
  }

  if (env.MAIL_DELIVERY !== 'smtp') {
    warnings.push(
      'MAIL_DELIVERY: e-mail is off (no receipts, no password-less sign-in codes, no staff alerts)',
    );
  }
  if (env.OTP_DELIVERY === 'disabled') {
    warnings.push('OTP_DELIVERY: sign-in codes are off; people can only use a password');
  }
  if (!env.ALERT_EMAIL) {
    warnings.push('ALERT_EMAIL: nobody is e-mailed when the API fails with an unexpected error');
  }
  if (env.PUSH_DELIVERY !== 'expo') {
    warnings.push('PUSH_DELIVERY: push notices are off (apps still work, they just do not ring)');
  }
  if (!env.PUBLIC_WEB_URL) {
    warnings.push('PUBLIC_WEB_URL: empty; links written in messages (tracking, app page) are lost');
  }
  if (!env.SUPPORT_WHATSAPP) warnings.push('SUPPORT_WHATSAPP: empty; no support button is shown');
  if (!env.ORGANIZATION_DOCUMENTS_REQUIRED) {
    warnings.push('ORGANIZATION_DOCUMENTS_REQUIRED: operators can be approved without documents');
  }
  if (env.WHATSAPP_DELIVERY === 'disabled' && env.TELEGRAM_DELIVERY === 'disabled') {
    warnings.push('WHATSAPP_DELIVERY / TELEGRAM_DELIVERY: no chat bot is on (optional)');
  }
  if (!env.REDIS_URL) {
    warnings.push('REDIS_URL: rate limits live in memory; keep exactly one API instance');
  }
  return { errors, warnings };
}
