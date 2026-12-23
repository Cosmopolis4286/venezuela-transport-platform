import { randomInt, randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import type {
  AuthResponse,
  OrganizationDocumentsResponse,
  OrganizationMembershipSummary,
  OtpChallengeResponse,
} from '@vtp/shared-types';
import { and, eq } from 'drizzle-orm';
import request from 'supertest';
import { DatabaseService } from '../src/database/database.service.js';
import { users } from '../src/modules/identity/identity.schema.js';
import { DocumentExpiryService } from '../src/modules/onboarding/document-expiry.service.js';
import { inboxNotices } from '../src/modules/notifications/notifications.schema.js';
import { NotificationsService } from '../src/modules/notifications/notifications.service.js';
import { organizationDocuments } from '../src/modules/organizations/organizations.schema.js';
import type { OtpMessage, OtpSender } from '../src/modules/identity/otp/otp-sender.js';

const expectDatabase = process.env.E2E_EXPECT_DATABASE === 'true';
const PDF = (label: string) => Buffer.from(`%PDF-1.4\n% ${label}\n`);
const uniqueRif = () => `J-${randomInt(10_000_000, 99_999_999)}-${randomInt(0, 9)}`;
const nextYear = `${new Date().getFullYear() + 1}-12-31`;

class CapturingOtpSender implements OtpSender {
  readonly sent: OtpMessage[] = [];
  async send(message: OtpMessage): Promise<void> {
    this.sent.push(message);
  }
  codeFor(destination: string): string {
    return this.sent.findLast((m) => m.destination === destination)!.code;
  }
}

/** The papers a line hands in to be affiliated, and the approval that asks for them (ADR-202). */
describe.runIf(expectDatabase)('Organization documents (e2e)', () => {
  let app: NestExpressApplication;
  let storageDir: string;
  const otp = new CapturingOtpSender();
  const http = () => request(app.getHttpServer());
  const db = () => app.get(DatabaseService).db;

  beforeAll(async () => {
    storageDir = await mkdtemp(join(tmpdir(), 'vtp-org-docs-'));
    process.env.FILE_STORAGE_LOCAL_DIR = storageDir;
    process.env.FILE_UPLOAD_MAX_BYTES = '4096';
    process.env.AUTH_RATE_LIMIT_MAX = '1000';
    process.env.OTP_RESEND_SECONDS = '0';
    process.env.OTP_MAX_PER_HOUR = '100';
    process.env.ORGANIZATION_DOCUMENTS_REQUIRED = 'true';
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
    delete process.env.ORGANIZATION_DOCUMENTS_REQUIRED;
    await app?.close();
    await rm(storageDir, { recursive: true, force: true });
  });

  const newUser = async (platformRole?: 'admin' | 'reviewer') => {
    const email = `orgdocs-${randomUUID()}@example.com`;
    const challenge = (
      await http()
        .post('/api/v1/auth/otp/request')
        .send({ channel: 'email', destination: email })
        .expect(202)
    ).body as OtpChallengeResponse;
    const res = (
      await http()
        .post('/api/v1/auth/otp/verify')
        .send({ challengeId: challenge.challengeId, code: otp.codeFor(email), client: 'web' })
        .expect(200)
    ).body as AuthResponse;
    if (platformRole) {
      await db().update(users).set({ platformRole }).where(eq(users.id, res.user.id));
    }
    return `Bearer ${res.tokens.accessToken}`;
  };

  it('collects the papers, reviews them and only then lets the platform approve', async () => {
    const owner = await newUser();
    const stranger = await newUser();
    const reviewer = await newUser('reviewer');
    const organization = (
      (
        await http()
          .post('/api/v1/organizations')
          .set('Authorization', owner)
          .send({ type: 'taxi_line', legalName: 'Línea de pruebas C.A.', rif: uniqueRif() })
          .expect(201)
      ).body as OrganizationMembershipSummary
    ).organization;
    const base = `/api/v1/organizations/${organization.id}/documents`;

    // Nothing handed in yet (a non-member does not even see that the organization exists): three papers are missing and approval is refused.
    const empty = (await http().get(base).set('Authorization', owner).expect(200))
      .body as OrganizationDocumentsResponse;
    expect(empty.required).toEqual([
      'rif_certificate',
      'transport_permit',
      'legal_representative_id',
    ]);
    expect(empty.missing).toHaveLength(3);
    expect(empty.complete).toBe(false);
    await http().get(base).set('Authorization', stranger).expect(404);
    const refused = await http()
      .post(`/api/v1/admin/organizations/${organization.id}/review`)
      .set('Authorization', reviewer)
      .send({ decision: 'approve' })
      .expect(409);
    expect(refused.body.error.reason).toBe('ORGANIZATION_DOCUMENTS_INCOMPLETE');

    // Hand in the papers: only a real JPG, PNG or PDF is stored, and only the required kinds.
    await http()
      .put(`${base}/rif_certificate`)
      .set('Authorization', owner)
      .attach('file', Buffer.from('not a document'), 'rif.pdf')
      .expect(400);
    await http()
      .put(`${base}/constitutive_act`)
      .set('Authorization', owner)
      .attach('file', PDF('acta'), 'acta.pdf')
      .expect(400);
    await http()
      .put(`${base}/rif_certificate`)
      .set('Authorization', owner)
      .attach('file', PDF('rif'), 'rif.pdf')
      .expect(200);
    await http()
      .put(`${base}/legal_representative_id`)
      .set('Authorization', owner)
      .attach('file', PDF('cedula'), 'cedula.pdf')
      .expect(200);
    const uploaded = (
      await http()
        .put(`${base}/transport_permit`)
        .set('Authorization', owner)
        .field('expiresOn', nextYear)
        .attach('file', PDF('permiso'), 'permiso.pdf')
        .expect(200)
    ).body as OrganizationDocumentsResponse;
    expect(uploaded.missing).toEqual([]);
    expect(uploaded.complete).toBe(false); // uploaded, but nobody accepted them yet

    // The reviewer reads the files and decides one by one.
    const platform = `/api/v1/admin/organizations/${organization.id}/documents`;
    const listed = (await http().get(platform).set('Authorization', reviewer).expect(200))
      .body as OrganizationDocumentsResponse;
    const file = await http()
      .get(`${platform}/${listed.documents[0]!.id}/file`)
      .set('Authorization', reviewer)
      .expect(200);
    expect(file.headers['content-type']).toBe('application/pdf');
    await http().get(platform).set('Authorization', stranger).expect(403);

    const [first, second, third] = listed.documents;
    await http()
      .post(`${platform}/${first!.id}/review`)
      .set('Authorization', reviewer)
      .send({ decision: 'reject' })
      .expect(400);
    const rejected = (
      await http()
        .post(`${platform}/${first!.id}/review`)
        .set('Authorization', reviewer)
        .send({ decision: 'reject', reason: 'La copia no se lee' })
        .expect(200)
    ).body as OrganizationDocumentsResponse;
    expect(rejected.documents.find((d) => d.id === first!.id)?.rejectionReason).toBe(
      'La copia no se lee',
    );
    for (const document of [second!, third!]) {
      await http()
        .post(`${platform}/${document.id}/review`)
        .set('Authorization', reviewer)
        .send({ decision: 'accept' })
        .expect(200);
    }
    await http()
      .post(`/api/v1/admin/organizations/${organization.id}/review`)
      .set('Authorization', reviewer)
      .send({ decision: 'approve' })
      .expect(409);

    // Replacing the rejected file sends it back to review; once accepted, approval goes through.
    const replaced = (
      await http()
        .put(`${base}/${first!.kind}`)
        .set('Authorization', owner)
        .attach('file', PDF('nuevo'), 'nuevo.pdf')
        .expect(200)
    ).body as OrganizationDocumentsResponse;
    const again = replaced.documents.find((d) => d.kind === first!.kind)!;
    expect(again.status).toBe('pending');
    await http()
      .post(`${platform}/${again.id}/review`)
      .set('Authorization', reviewer)
      .send({ decision: 'accept' })
      .expect(200);
    const approved = await http()
      .post(`/api/v1/admin/organizations/${organization.id}/review`)
      .set('Authorization', reviewer)
      .send({ decision: 'approve' })
      .expect(200);
    expect(approved.body.status).toBe('active');
    // The owner can read their own file back.
    await http().get(`${base}/${again.id}/file`).set('Authorization', owner).expect(200);

    // The permit is about to expire: the sweep reminds the managers once (ADR-204).
    const soon = new Date(Date.now() + 10 * 86_400_000).toISOString().slice(0, 10);
    await app
      .get(DatabaseService)
      .db.update(organizationDocuments)
      .set({ expiresOn: soon })
      .where(
        and(
          eq(organizationDocuments.organizationId, organization.id),
          eq(organizationDocuments.kind, 'transport_permit'),
        ),
      );
    const sweeper = app.get(DocumentExpiryService);
    expect((await sweeper.sweep()).reminded).toBeGreaterThanOrEqual(1);
    await app.get(NotificationsService).settled();
    const notices = () =>
      app
        .get(DatabaseService)
        .db.select({ userId: inboxNotices.userId })
        .from(inboxNotices)
        .where(
          and(
            eq(inboxNotices.kind, 'document_expiring'),
            eq(inboxNotices.referenceId, organization.id),
          ),
        );
    expect((await notices()).length).toBeGreaterThanOrEqual(1);
    const before = (await notices()).length;
    await sweeper.sweep();
    await app.get(NotificationsService).settled();
    expect((await notices()).length).toBe(before);
  });
});
