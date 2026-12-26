import { Controller, Get } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { isApiErrorResponse } from '@vtp/shared-types';
import request from 'supertest';
import { Public } from '../src/modules/identity/auth.decorators.js';

// Test-only route: no real throttled endpoint exists yet.
@Public()
@Controller({ path: 'rate-limit-probe', version: '1' })
class ProbeController {
  @Get()
  get(): { ok: true } {
    return { ok: true };
  }
}

describe('Global rate limit (e2e)', () => {
  let app: NestExpressApplication;

  beforeAll(async () => {
    // ConfigModule reads the environment when AppModule is first imported,
    // so set the limit before a dynamic import (static imports are hoisted).
    process.env.RATE_LIMIT_MAX = '3';
    process.env.RATE_LIMIT_SIGNED_MAX = '6';
    const { AppModule } = await import('../src/app.module.js');
    const { configureApp } = await import('../src/app.setup.js');
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
      controllers: [ProbeController],
    }).compile();
    app = moduleRef.createNestApplication<NestExpressApplication>();
    configureApp(app);
    await app.init();
  });

  afterAll(async () => {
    await app.close();
    delete process.env.RATE_LIMIT_MAX;
    delete process.env.RATE_LIMIT_SIGNED_MAX;
  });

  it('returns 429 with the shared error shape once the limit is exceeded', async () => {
    for (let i = 0; i < 3; i++) {
      await request(app.getHttpServer()).get('/api/v1/rate-limit-probe').expect(200);
    }
    const res = await request(app.getHttpServer()).get('/api/v1/rate-limit-probe').expect(429);
    expect(isApiErrorResponse(res.body)).toBe(true);
    expect(res.body.error.code).toBe('RATE_LIMITED');
  });

  // Phones in one terminal share an IP: requests with a session token have their own, higher
  // bucket, and cannot spend the anonymous one (ADR-302).
  it('gives requests with a session token a separate, higher limit', async () => {
    const ip = '203.0.113.7';
    const get = (auth?: string) => {
      const req = request(app.getHttpServer())
        .get('/api/v1/rate-limit-probe')
        .set('X-Forwarded-For', ip);
      return auth ? req.set('Authorization', auth) : req;
    };
    // Trusting no proxy in this file, every request here shares the loopback address; the buckets
    // are already partly used by the test above, so only the relative behaviour is checked.
    const statuses: number[] = [];
    for (let i = 0; i < 8; i++) statuses.push((await get('Bearer not-a-real-token')).status);
    expect(statuses.filter((s) => s === 200).length).toBeGreaterThan(3);
    expect(statuses.at(-1)).toBe(429);
  });
});
