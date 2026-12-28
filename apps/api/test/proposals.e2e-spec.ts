import { randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import type { AuthResponse, Proposal, ProposalInput, ProposalSummary } from '@vtp/shared-types';
import { eq } from 'drizzle-orm';
import request from 'supertest';
import { DatabaseService } from '../src/database/database.service.js';
import { users } from '../src/modules/identity/identity.schema.js';

const expectDatabase = process.env.E2E_EXPECT_DATABASE === 'true';

const INPUT: ProposalInput = {
  title: 'TransDelta – piloto',
  vtpName: 'VTP C.A.',
  vtpRif: 'J-00000000-0',
  vtpAddress: 'Ciudad Guayana',
  companyName: 'TransDelta C.A.',
  companyRif: 'J-12345678-9',
  companyAddress: 'Tucupita',
  representativeName: 'Ana Pérez',
  representativeId: 'V-12345678',
  routes: 'San Félix → Tucupita\nEl Triunfo → Tucupita',
  startDate: '2027-01-15',
  durationDays: 60,
  pilotCommissionPercent: '8',
  afterCommissionPercent: '',
  settlementFrequency: 'weekly',
  supportChannel: 'WhatsApp',
  supportHours: '8 a. m. a 6 p. m.',
  noticeDays: 7,
  refundPolicy: 'la estándar de la plataforma',
  mayNameCompany: false,
  jurisdiction: 'Tribunales de Tucupita',
  city: 'Tucupita',
};

/** Proposals printed for transport companies (ADR-332): administrators only. */
describe.runIf(expectDatabase)('Proposals (e2e)', () => {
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
  });

  afterAll(async () => {
    await app?.close();
  });

  const person = async (platformRole?: 'admin' | 'support' | 'finance') => {
    const res = (
      await http()
        .post('/api/v1/auth/register')
        .send({
          email: `prop-${randomUUID()}@example.com`,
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
    return { id: res.user.id, auth: `Bearer ${res.tokens.accessToken}` };
  };

  it('keeps a company proposal: only administrators, validated, editable and deletable', async () => {
    const admin = await person('admin');
    // Not for anyone else, not even the other platform roles.
    for (const other of [await person(), await person('support'), await person('finance')]) {
      await http().get('/api/v1/admin/proposals').set('Authorization', other.auth).expect(403);
      await http()
        .post('/api/v1/admin/proposals')
        .set('Authorization', other.auth)
        .send(INPUT)
        .expect(403);
    }

    // Validation: a name for the company, percentages from 0 to 100, days within limits.
    const create = (body: object) =>
      http().post('/api/v1/admin/proposals').set('Authorization', admin.auth).send(body);
    await create({ ...INPUT, companyName: '' }).expect(400);
    await create({ ...INPUT, pilotCommissionPercent: '120' }).expect(400);
    await create({ ...INPUT, pilotCommissionPercent: 'mucho' }).expect(400);
    await create({ ...INPUT, durationDays: 3 }).expect(400);
    await create({ ...INPUT, noticeDays: 0 }).expect(400);
    await create({ ...INPUT, startDate: '15/01/2027' }).expect(400);
    await create({ ...INPUT, settlementFrequency: 'daily' }).expect(400);

    const created = (await create(INPUT).expect(201)).body as Proposal;
    expect(created).toMatchObject({
      title: INPUT.title,
      companyName: 'TransDelta C.A.',
      startDate: '2027-01-15',
      pilotCommissionPercent: '8',
      afterCommissionPercent: '',
      createdBy: 'Persona Prueba',
    });

    // A blank date and blank texts are allowed (they print as lines to fill in).
    const blank = (
      await create({
        ...INPUT,
        title: 'En blanco',
        startDate: null,
        companyRif: '',
        pilotCommissionPercent: '',
      }).expect(201)
    ).body as Proposal;
    expect(blank.startDate).toBeNull();

    const list = (
      await http().get('/api/v1/admin/proposals').set('Authorization', admin.auth).expect(200)
    ).body as ProposalSummary[];
    expect(list.map((p) => p.id)).toEqual(expect.arrayContaining([created.id, blank.id]));
    expect(list.find((p) => p.id === created.id)).toMatchObject({ companyName: 'TransDelta C.A.' });

    const url = `/api/v1/admin/proposals/${created.id}`;
    const edited = (
      await http()
        .put(url)
        .set('Authorization', admin.auth)
        .send({ ...INPUT, pilotCommissionPercent: '7,5', mayNameCompany: true, durationDays: 90 })
        .expect(200)
    ).body as Proposal;
    expect(edited).toMatchObject({
      pilotCommissionPercent: '7,5',
      mayNameCompany: true,
      durationDays: 90,
    });
    expect(
      ((await http().get(url).set('Authorization', admin.auth).expect(200)).body as Proposal)
        .durationDays,
    ).toBe(90);

    await http()
      .get(`/api/v1/admin/proposals/${randomUUID()}`)
      .set('Authorization', admin.auth)
      .expect(404);
    await http()
      .get('/api/v1/admin/proposals/no-es-un-id')
      .set('Authorization', admin.auth)
      .expect(400);

    await http().delete(url).set('Authorization', admin.auth).expect(204);
    await http().get(url).set('Authorization', admin.auth).expect(404);
    await http().delete(url).set('Authorization', admin.auth).expect(404);
  });
});
