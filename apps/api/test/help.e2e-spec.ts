import { randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import {
  HELP_DEFAULTS,
  type AdminHelpEntry,
  type AuthResponse,
  type HelpEntry,
  type HelpPreviewEntry,
  type InboxResponse,
} from '@vtp/shared-types';
import { eq } from 'drizzle-orm';
import request from 'supertest';
import { DatabaseService } from '../src/database/database.service.js';
import { helpEntries } from '../src/modules/help/help.schema.js';
import { users } from '../src/modules/identity/identity.schema.js';
import { HelpService } from '../src/modules/help/help.service.js';
import { NotificationsService } from '../src/modules/notifications/notifications.service.js';

const expectDatabase = process.env.E2E_EXPECT_DATABASE === 'true';

/** Help center (ADR-172): built-in content until the platform edits it, then its own entries. */
describe.runIf(expectDatabase)('Help center (e2e)', () => {
  let app: NestExpressApplication;
  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    process.env.AUTH_RATE_LIMIT_MAX = '1000';
    process.env.RATE_LIMIT_MAX = '10000';
    const { AppModule } = await import('../src/app.module.js');
    const { configureApp } = await import('../src/app.setup.js');
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication<NestExpressApplication>();
    configureApp(app);
    await app.init();
    await app.get(DatabaseService).db.delete(helpEntries);
  });

  afterAll(async () => {
    await app?.get(DatabaseService).db.delete(helpEntries);
    await app?.close();
  });

  const person = async (platformRole?: 'admin') => {
    const res = (
      await http()
        .post('/api/v1/auth/register')
        .send({
          email: `help-${randomUUID()}@example.com`,
          password: 'una frase larga de prueba',
          firstName: 'Persona',
          lastName: 'Prueba',
          client: 'web',
          acceptTerms: true,
        })
        .expect(201)
    ).body as AuthResponse;
    if (platformRole) {
      await app
        .get(DatabaseService)
        .db.update(users)
        .set({ platformRole })
        .where(eq(users.id, res.user.id));
    }
    return `Bearer ${res.tokens.accessToken}`;
  };

  const draft = {
    kind: 'faq',
    audiences: ['passenger'],
    published: true,
    content: {
      es: { title: '  ¿Hola?  ', body: 'Respuesta' },
      en: { title: 'Hi?', body: 'Answer' },
    },
  };

  it('serves the built-in content while nothing is saved', async () => {
    const list = (await http().get('/api/v1/help?audience=passenger&locale=en').expect(200))
      .body as HelpEntry[];
    expect(list.length).toBeGreaterThan(0);
    expect(list.some((e) => e.title === 'How do I pay for my booking?')).toBe(true);
    await http().get('/api/v1/help?audience=nobody').expect(400);
  });

  it('lets only staff edit, and serves the edited entries by audience and language', async () => {
    const admin = await person('admin');
    const nobody = await person();
    await http().get('/api/v1/admin/help').set('Authorization', nobody).expect(403);
    await http().post('/api/v1/admin/help').set('Authorization', nobody).send(draft).expect(403);

    const created = (
      await http().post('/api/v1/admin/help').set('Authorization', admin).send(draft).expect(201)
    ).body as AdminHelpEntry;
    expect(created.content.es?.title).toBe('¿Hola?');

    // From now on the table is the source: the built-ins are gone and the empty audience too.
    const en = (await http().get('/api/v1/help?audience=passenger&locale=en').expect(200))
      .body as HelpEntry[];
    expect(en.map((e) => e.title)).toEqual(['Hi?']);
    const pt = (await http().get('/api/v1/help?audience=passenger&locale=pt-BR').expect(200))
      .body as HelpEntry[];
    expect(pt.map((e) => e.title)).toEqual(['¿Hola?']);
    expect((await http().get('/api/v1/help?audience=driver').expect(200)).body).toEqual([]);

    await http()
      .put(`/api/v1/admin/help/${created.id}`)
      .set('Authorization', admin)
      .send({ ...draft, published: false })
      .expect(200);
    expect((await http().get('/api/v1/help?audience=passenger').expect(200)).body).toEqual([]);

    await http()
      .post('/api/v1/admin/help')
      .set('Authorization', admin)
      .send({ ...draft, content: { en: { title: 'x', body: 'y' } } })
      .expect(400);
    await http()
      .post('/api/v1/admin/help')
      .set('Authorization', admin)
      .send({ ...draft, audiences: [] })
      .expect(400);
    await http().post('/api/v1/admin/help/defaults').set('Authorization', admin).expect(409);

    await http().delete(`/api/v1/admin/help/${created.id}`).set('Authorization', admin).expect(204);
    await http().delete(`/api/v1/admin/help/${created.id}`).set('Authorization', admin).expect(404);
  });

  it('copies the built-in content so it can be edited, once', async () => {
    const admin = await person('admin');
    const seeded = (
      await http().post('/api/v1/admin/help/defaults').set('Authorization', admin).expect(201)
    ).body as AdminHelpEntry[];
    expect(seeded).toHaveLength(HELP_DEFAULTS.length);
    await http().post('/api/v1/admin/help/defaults').set('Authorization', admin).expect(409);
  });

  it('schedules news, previews each audience and announces once when it goes live', async () => {
    await app.get(DatabaseService).db.delete(helpEntries);
    const admin = await person('admin');
    const reader = await person();
    const later = new Date(Date.now() + 86_400_000).toISOString();
    const news = {
      kind: 'news',
      audiences: ['passenger'],
      published: true,
      notify: true,
      publishAt: later,
      date: '2026-12-24',
      content: { es: { title: 'Compra más fácil', body: 'Ahora se paga en un paso.' } },
    };
    const created = (
      await http().post('/api/v1/admin/help').set('Authorization', admin).send(news).expect(201)
    ).body as AdminHelpEntry;
    expect(created.publishAt).toBe(later);
    expect(created.notifiedAt).toBeNull();

    // Scheduled: hidden from the readers, no notice yet, but the preview shows it as scheduled.
    expect((await http().get('/api/v1/help?audience=passenger').expect(200)).body).toEqual([]);
    const preview = (
      await http()
        .get('/api/v1/admin/help/preview?audience=passenger')
        .set('Authorization', admin)
        .expect(200)
    ).body as HelpPreviewEntry[];
    expect(preview).toMatchObject([{ title: 'Compra más fácil', state: 'scheduled' }]);
    await http()
      .get('/api/v1/admin/help/preview?audience=passenger')
      .set('Authorization', reader)
      .expect(403);
    await http()
      .get('/api/v1/admin/help/preview?audience=nobody')
      .set('Authorization', admin)
      .expect(400);
    await app.get(NotificationsService).settled();
    const inbox = async () =>
      (
        (await http().get('/api/v1/me/notices').set('Authorization', reader).expect(200))
          .body as InboxResponse
      ).items.filter((n) => n.kind === 'help_news');
    expect(await inbox()).toHaveLength(0);

    // Its time comes: saving (or the minute sweep) makes it live and tells the audience once.
    await http()
      .put(`/api/v1/admin/help/${created.id}`)
      .set('Authorization', admin)
      .send({ ...news, publishAt: new Date(Date.now() - 1000).toISOString() })
      .expect(200);
    await app.get(NotificationsService).settled();
    expect((await http().get('/api/v1/help?audience=passenger').expect(200)).body).toHaveLength(1);
    expect(await inbox()).toHaveLength(1);

    // Editing it again, or the sweep, never repeats the notice.
    await http()
      .put(`/api/v1/admin/help/${created.id}`)
      .set('Authorization', admin)
      .send({
        ...news,
        publishAt: null,
        content: { es: { title: 'Compra más fácil', body: 'Texto nuevo.' } },
      })
      .expect(200);
    expect(await app.get(HelpService).announceDue()).toBe(0);
    await app.get(NotificationsService).settled();
    expect(await inbox()).toHaveLength(1);
  });
});
