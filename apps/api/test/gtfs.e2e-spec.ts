import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request from 'supertest';

const expectDatabase = process.env.E2E_EXPECT_DATABASE === 'true';

/** The public GTFS feed of the active routes (ADR-081). */
describe.runIf(expectDatabase)('GTFS feed (e2e)', () => {
  let app: NestExpressApplication;

  beforeAll(async () => {
    const { AppModule } = await import('../src/app.module.js');
    const { configureApp } = await import('../src/app.setup.js');
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication<NestExpressApplication>();
    configureApp(app);
    await app.init();
  });

  afterAll(async () => {
    await app?.close();
  });

  it('is public and serves a zip with the required files', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/public/gtfs.zip')
      .buffer(true)
      .parse((r, done) => {
        const chunks: Buffer[] = [];
        r.on('data', (c: Buffer) => chunks.push(c));
        r.on('end', () => done(null, Buffer.concat(chunks)));
      })
      .expect(200);
    expect(res.headers['content-type']).toContain('application/zip');
    const body = res.body as Buffer;
    expect(body.readUInt32LE(0)).toBe(0x04034b50);
    for (const file of ['agency.txt', 'stops.txt', 'routes.txt', 'trips.txt', 'stop_times.txt']) {
      expect(body.includes(Buffer.from(file))).toBe(true);
    }
  });
});
