import { randomInt, randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import type {
  AuthResponse,
  DocumentException,
  DocumentExceptionRule,
  IndependentLine,
  OtpChallengeResponse,
  ProviderApplication,
} from '@vtp/shared-types';
import { eq } from 'drizzle-orm';
import request from 'supertest';
import { DatabaseService } from '../src/database/database.service.js';
import { vehicleDocuments, vehicles } from '../src/modules/fleet/fleet.schema.js';
import { users } from '../src/modules/identity/identity.schema.js';
import type { OtpMessage, OtpSender } from '../src/modules/identity/otp/otp-sender.js';
import { documentExceptions } from '../src/modules/onboarding/onboarding.schema.js';

const expectDatabase = process.env.E2E_EXPECT_DATABASE === 'true';
const PDF = (label: string) => Buffer.from(`%PDF-1.4\n% ${label}\n`);
const PNG = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.from('png'),
]);
const nextYear = `${new Date().getFullYear() + 1}-12-31`;
const uniqueRif = () => `J-${randomInt(10_000_000, 99_999_999)}-${randomInt(0, 9)}`;

class CapturingOtpSender implements OtpSender {
  readonly sent: OtpMessage[] = [];
  async send(message: OtpMessage): Promise<void> {
    this.sent.push(message);
  }
  codeFor(destination: string): string {
    return this.sent.findLast((m) => m.destination === destination)!.code;
  }
}

/** Temporary exceptions to a required document (ADR-072). */
describe.runIf(expectDatabase)('Document exceptions (e2e)', () => {
  let app: NestExpressApplication;
  let storageDir: string;
  const otp = new CapturingOtpSender();
  const http = () => request(app.getHttpServer());
  const db = () => app.get(DatabaseService).db;

  beforeAll(async () => {
    storageDir = await mkdtemp(join(tmpdir(), 'vtp-exceptions-'));
    process.env.FILE_STORAGE_LOCAL_DIR = storageDir;
    process.env.FILE_UPLOAD_MAX_BYTES = '4096';
    process.env.AUTH_RATE_LIMIT_MAX = '1000';
    process.env.OTP_RESEND_SECONDS = '0';
    process.env.OTP_MAX_PER_HOUR = '100';
    const { AppModule } = await import('../src/app.module.js');
    const { configureApp } = await import('../src/app.setup.js');
    const { OTP_SENDER } = await import('../src/modules/identity/otp/otp-sender.js');
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(OTP_SENDER)
      .useValue(otp)
      .compile();
    app = moduleRef.createNestApplication<NestExpressApplication>();
    configureApp(app);
    await app.init();
  });

  afterAll(async () => {
    await app?.close();
    await rm(storageDir, { recursive: true, force: true });
  });

  const newUser = async (platformRole?: 'admin' | 'reviewer') => {
    const email = `exc-${randomUUID()}@example.com`;
    const challenge = (
      await http()
        .post('/api/v1/auth/otp/request')
        .send({ channel: 'email', destination: email })
        .expect(202)
    ).body as OtpChallengeResponse;
    const res = (
      await http()
        .post('/api/v1/auth/otp/verify')
        .send({ challengeId: challenge.challengeId, code: otp.codeFor(email), client: 'transport' })
        .expect(200)
    ).body as AuthResponse;
    if (platformRole) {
      await db().update(users).set({ platformRole }).where(eq(users.id, res.user.id));
    }
    return { auth: `Bearer ${res.tokens.accessToken}`, user: res.user };
  };

  const independentTaxiLine = async (admin: { auth: string }) => {
    await http().post('/api/v1/admin/independent-lines').set('Authorization', admin.auth).send({
      type: 'taxi_line',
      legalName: 'VTP Taxis (pruebas)',
      tradeName: 'VTP',
      rif: uniqueRif(),
    });
    const lines = (
      await http()
        .get('/api/v1/admin/independent-lines')
        .set('Authorization', admin.auth)
        .expect(200)
    ).body as IndependentLine[];
    return lines.find((l) => l.organization.type === 'taxi_line')!.organization;
  };

  let counter = 0;
  /** A driver with an open application and every document but the ones in `skip`. */
  const driverWith = async (skip: string[]) => {
    counter += 1;
    const driver = await newUser();
    const plate = `EX${randomInt(100, 999)}${String.fromCharCode(65 + (counter % 26))}${String.fromCharCode(65 + ((counter * 5) % 26))}`;
    const created = (
      await http()
        .post('/api/v1/me/application')
        .set('Authorization', driver.auth)
        .send({
          mode: 'car',
          firstName: 'Luis',
          lastName: 'Excepción',
          documentType: 'V',
          documentNumber: `V-${randomInt(10_000_000, 30_000_000)}`,
          birthDate: '1990-04-21',
          state: 'Bolívar',
          city: 'Casacoima',
          vehicle: { plate, make: 'Toyota', model: 'Corolla', year: 2015, color: 'Blanco' },
        })
        .expect(201)
    ).body as ProviderApplication;
    const upload = (kind: string, file: Buffer, name: string, expiresOn?: string) => {
      const req = http()
        .put(`/api/v1/me/application/documents/${kind}`)
        .set('Authorization', driver.auth)
        .attach('file', file, name);
      return (expiresOn ? req.field('expiresOn', expiresOn) : req).expect(200);
    };
    const all: [string, Buffer, string, string?][] = [
      ['identity_document', PNG, 'cedula.png'],
      ['driver_license', PDF('licencia'), 'licencia.pdf', nextYear],
      ['medical_certificate', PDF('medico'), 'medico.pdf'],
      ['vehicle_registration', PDF('carnet'), 'carnet.pdf'],
      ['liability_insurance', PDF('rcv'), 'rcv.pdf', nextYear],
    ];
    for (const [kind, file, name, expiresOn] of all) {
      if (!skip.includes(kind)) await upload(kind, file, name, expiresOn);
    }
    return { driver, plate, applicationId: created.id };
  };

  const grant = (auth: string, applicationId: string, body: Record<string, unknown>) =>
    http()
      .post(`/api/v1/admin/applications/${applicationId}/exceptions`)
      .set('Authorization', auth)
      .send(body);
  const acknowledge = (auth: string, id: string) =>
    http().post(`/api/v1/me/application/exceptions/${id}/acknowledge`).set('Authorization', auth);
  const mine = async (auth: string) =>
    (await http().get('/api/v1/me/application').set('Authorization', auth).expect(200))
      .body as ProviderApplication;
  const approve = async (auth: string, applicationId: string) => {
    const application = (
      await http()
        .get(`/api/v1/admin/applications/${applicationId}`)
        .set('Authorization', auth)
        .expect(200)
    ).body as ProviderApplication;
    return http()
      .post(`/api/v1/admin/applications/${applicationId}/review`)
      .set('Authorization', auth)
      .send({
        decision: 'approve',
        documents: application.documents.map((d) => ({ documentId: d.id, status: 'accepted' })),
      });
  };
  const goOnline = (auth: string) =>
    http().put('/api/v1/me/taxi/availability').set('Authorization', auth).send({ online: true });

  it('is configurable, needs the driver to confirm, and ends by itself', async () => {
    const admin = await newUser('admin');
    const reviewer = await newUser('reviewer');
    await independentTaxiLine(admin);

    // --- The rules: only an admin sets them; the ID and the licence can never be waived.
    await http()
      .put('/api/v1/admin/document-exception-rules')
      .set('Authorization', reviewer.auth)
      .send({ rules: [] })
      .expect(403);
    for (const rules of [
      [{ kind: 'identity_document', maxDays: 10 }],
      [{ kind: 'driver_license', maxDays: 10 }],
      [{ kind: 'medical_certificate', maxDays: 500 }],
      [{ kind: 'medical_certificate', maxDays: 0 }],
    ]) {
      await http()
        .put('/api/v1/admin/document-exception-rules')
        .set('Authorization', admin.auth)
        .send({ rules })
        .expect(400);
    }
    // With no rules, nothing can be waived (the default).
    await http()
      .put('/api/v1/admin/document-exception-rules')
      .set('Authorization', admin.auth)
      .send({ rules: [] })
      .expect(200);
    const { driver, applicationId } = await driverWith(['medical_certificate']);
    expect(
      (
        await grant(reviewer.auth, applicationId, {
          kind: 'medical_certificate',
          days: 10,
          reason: 'No lo ha renovado, en trámite',
        }).expect(409)
      ).body.error.reason,
    ).toBe('DOCUMENT_EXCEPTION_NOT_ALLOWED');

    const rules = (
      await http()
        .put('/api/v1/admin/document-exception-rules')
        .set('Authorization', admin.auth)
        .send({ rules: [{ kind: 'medical_certificate', maxDays: 30 }] })
        .expect(200)
    ).body as DocumentExceptionRule[];
    expect(rules).toEqual([{ kind: 'medical_certificate', maxDays: 30 }]);
    expect(
      (
        await http()
          .get('/api/v1/admin/document-exception-rules')
          .set('Authorization', reviewer.auth)
          .expect(200)
      ).body,
    ).toEqual(rules);

    // --- Granting: a reason, within the rule, for a document that is missing.
    const reason = 'El certificado está en trámite, lo trae en 3 semanas';
    await grant(reviewer.auth, applicationId, {
      kind: 'medical_certificate',
      days: 10,
      reason: 'corto',
    }).expect(400);
    expect(
      (
        await grant(reviewer.auth, applicationId, {
          kind: 'medical_certificate',
          days: 45,
          reason,
        }).expect(409)
      ).body.error.reason,
    ).toBe('DOCUMENT_EXCEPTION_TOO_LONG');
    expect(
      (
        await grant(reviewer.auth, applicationId, {
          kind: 'vehicle_registration',
          days: 10,
          reason,
        }).expect(409)
      ).body.error.reason,
    ).toBe('DOCUMENT_EXCEPTION_NOT_ALLOWED');
    // The ID and the licence are refused by validation, whatever the rules.
    await grant(reviewer.auth, applicationId, { kind: 'driver_license', days: 10, reason }).expect(
      400,
    );
    // Staff without review permission cannot grant.
    await grant(driver.auth, applicationId, {
      kind: 'medical_certificate',
      days: 10,
      reason,
    }).expect(403);

    const granted = (
      await grant(reviewer.auth, applicationId, {
        kind: 'medical_certificate',
        days: 20,
        reason,
      }).expect(200)
    ).body as DocumentException[];
    expect(granted).toHaveLength(1);
    expect(granted[0]).toMatchObject({ kind: 'medical_certificate', state: 'pending', reason });
    expect(
      (
        await grant(reviewer.auth, applicationId, {
          kind: 'medical_certificate',
          days: 5,
          reason,
        }).expect(409)
      ).body.error.reason,
    ).toBe('DOCUMENT_EXCEPTION_EXISTS');

    // --- Until the driver confirms, the document is still missing and the application cannot go.
    expect((await mine(driver.auth)).missingDocuments).toEqual(['medical_certificate']);
    await http()
      .post('/api/v1/me/application/submit')
      .set('Authorization', driver.auth)
      .expect(400);
    // Only its owner can confirm it.
    const stranger = await newUser();
    await acknowledge(stranger.auth, granted[0]!.id).expect(404);
    const confirmed = (await acknowledge(driver.auth, granted[0]!.id).expect(200))
      .body as DocumentException[];
    expect(confirmed[0]).toMatchObject({ state: 'active' });
    expect(confirmed[0]!.acknowledgedAt).not.toBeNull();
    expect((await mine(driver.auth)).missingDocuments).toEqual([]);
    await http()
      .post('/api/v1/me/application/submit')
      .set('Authorization', driver.auth)
      .expect(200);

    // --- Staff approve with the document waived; the driver works meanwhile.
    expect((await approve(reviewer.auth, applicationId)).status).toBe(200);
    expect((await goOnline(driver.auth).expect(200)).body.online).toBe(true);

    // --- When the term ends without the document, the driver goes offline and cannot come back.
    await db()
      .update(documentExceptions)
      .set({ expiresOn: '2020-01-01' })
      .where(eq(documentExceptions.id, granted[0]!.id));
    expect(((await mine(driver.auth)).exceptions[0] as DocumentException).state).toBe('expired');
    const { DocumentExpiryService } =
      await import('../src/modules/onboarding/document-expiry.service.js');
    const swept = await app.get(DocumentExpiryService).sweep();
    expect(swept.offline).toBeGreaterThanOrEqual(1);
    expect((await goOnline(driver.auth).expect(409)).body.error.reason).toBe(
      'DRIVER_DOCUMENTS_EXPIRED',
    );
  });

  it('can be revoked by staff, which takes the driver offline', async () => {
    const admin = await newUser('admin');
    const reviewer = await newUser('reviewer');
    await independentTaxiLine(admin);
    await http()
      .put('/api/v1/admin/document-exception-rules')
      .set('Authorization', admin.auth)
      .send({ rules: [{ kind: 'medical_certificate', maxDays: 30 }] })
      .expect(200);
    const { driver, applicationId } = await driverWith(['medical_certificate']);
    const reason = 'En trámite, lo presenta la próxima semana';
    const [exception] = (
      await grant(reviewer.auth, applicationId, {
        kind: 'medical_certificate',
        days: 15,
        reason,
      }).expect(200)
    ).body as DocumentException[];
    await acknowledge(driver.auth, exception!.id).expect(200);
    await http()
      .post('/api/v1/me/application/submit')
      .set('Authorization', driver.auth)
      .expect(200);
    expect((await approve(reviewer.auth, applicationId)).status).toBe(200);
    await goOnline(driver.auth).expect(200);

    const revoked = (
      await http()
        .delete(`/api/v1/admin/applications/${applicationId}/exceptions/${exception!.id}`)
        .set('Authorization', reviewer.auth)
        .expect(200)
    ).body as DocumentException[];
    expect(revoked[0]).toMatchObject({ state: 'revoked' });
    expect((await goOnline(driver.auth).expect(409)).body.error.reason).toBe(
      'DRIVER_DOCUMENTS_EXPIRED',
    );
  });

  it('an RCV exception stands in for the policy: the vehicle stops when it ends', async () => {
    const admin = await newUser('admin');
    const reviewer = await newUser('reviewer');
    await independentTaxiLine(admin);
    await http()
      .put('/api/v1/admin/document-exception-rules')
      .set('Authorization', admin.auth)
      .send({ rules: [{ kind: 'liability_insurance', maxDays: 10 }] })
      .expect(200);
    const { driver, plate, applicationId } = await driverWith(['liability_insurance']);
    const [exception] = (
      await grant(reviewer.auth, applicationId, {
        kind: 'liability_insurance',
        days: 7,
        reason: 'Está comprando la póliza, la muestra en una semana',
      }).expect(200)
    ).body as DocumentException[];
    await acknowledge(driver.auth, exception!.id).expect(200);
    await http()
      .post('/api/v1/me/application/submit')
      .set('Authorization', driver.auth)
      .expect(200);
    expect((await approve(reviewer.auth, applicationId)).status).toBe(200);

    const [vehicle] = await db().select().from(vehicles).where(eq(vehicles.plate, plate));
    const [insurance] = await db()
      .select()
      .from(vehicleDocuments)
      .where(eq(vehicleDocuments.vehicleId, vehicle!.id));
    // The existing insurance gate reads this date: after it, the vehicle takes no rides.
    expect(insurance).toMatchObject({
      kind: 'insurance',
      number: 'Excepción temporal: sin póliza RCV verificada',
      expiresOn: exception!.expiresOn,
    });

    // Revoking it ends the stand-in at once.
    await http()
      .delete(`/api/v1/admin/applications/${applicationId}/exceptions/${exception!.id}`)
      .set('Authorization', reviewer.auth)
      .expect(200);
    const [after] = await db()
      .select()
      .from(vehicleDocuments)
      .where(eq(vehicleDocuments.vehicleId, vehicle!.id));
    expect(after!.expiresOn < new Date().toISOString().slice(0, 10)).toBe(true);
  });
});
