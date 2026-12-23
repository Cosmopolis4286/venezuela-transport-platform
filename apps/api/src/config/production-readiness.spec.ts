import { describe, expect, it } from 'vitest';
import { validateEnv } from './env.schema.js';
import { productionReadiness } from './production-readiness.js';

const good = {
  NODE_ENV: 'production',
  DATABASE_HOST: 'postgres',
  DATABASE_NAME: 'vtp',
  DATABASE_USER: 'vtp_app',
  DATABASE_PASSWORD: 'a-long-unique-database-password',
  AUTH_SECRET: 'f'.repeat(64),
  CORS_ORIGINS: 'https://app.example.ve',
  API_TRUST_PROXY_HOPS: '1',
  OTP_DELIVERY: 'disabled',
};

function check(overrides: Record<string, string> = {}) {
  const raw = { ...good, ...overrides };
  return productionReadiness(raw, validateEnv(raw));
}

describe('productionReadiness', () => {
  it('accepts a minimal valid setup and lists what is still off as warnings', () => {
    const { errors, warnings } = check();
    expect(errors).toEqual([]);
    expect(warnings.join('\n')).toContain('MAIL_DELIVERY');
    expect(warnings.join('\n')).toContain('REDIS_URL');
  });

  it('flags placeholders left from env.example by name only', () => {
    const { errors } = check({ SMTP_PASSWORD: 'REPLACE_WITH_SMTP_PASSWORD' });
    expect(errors).toEqual(['SMTP_PASSWORD: still has the REPLACE_… placeholder']);
  });

  it('requires the proxy hop and https origins', () => {
    const { errors } = check({
      API_TRUST_PROXY_HOPS: '0',
      CORS_ORIGINS: 'http://app.example.ve',
    });
    expect(errors.join('\n')).toContain('API_TRUST_PROXY_HOPS');
    expect(errors.join('\n')).toContain('https origins');
  });

  it('drops warnings for the features that are configured', () => {
    const { warnings } = check({
      MAIL_DELIVERY: 'smtp',
      SMTP_HOST: 'smtp.example.ve',
      OTP_DELIVERY: 'email',
      ALERT_EMAIL: 'ops@example.ve',
      PUSH_DELIVERY: 'expo',
      PUBLIC_WEB_URL: 'https://app.example.ve',
      SUPPORT_WHATSAPP: '+58 412 123 4567',
      ORGANIZATION_DOCUMENTS_REQUIRED: 'true',
      REDIS_URL: 'redis://redis:6379',
    });
    expect(warnings.join('\n')).not.toMatch(/MAIL_DELIVERY|OTP_DELIVERY|ALERT_EMAIL|PUSH_DELIVERY/);
    expect(warnings.join('\n')).not.toMatch(/PUBLIC_WEB_URL|SUPPORT_WHATSAPP|REDIS_URL/);
  });
});
