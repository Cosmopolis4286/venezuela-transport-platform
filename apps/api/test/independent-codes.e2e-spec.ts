import { randomInt, randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import type {
  AuthResponse,
  CreatedIndependentAccessCode,
  IndependentLine,
  OtpChallengeResponse,
} from '@vtp/shared-types';
import { eq } from 'drizzle-orm';
import request from 'supertest';
import { DatabaseService } from '../src/database/database.service.js';
import { applications } from '../src/modules/onboarding/onboarding.schema.js';
import { users } from '../src/modules/identity/identity.schema.js';
import type { OtpMessage, OtpSender } from '../src/modules/identity/otp/otp-sender.js';

const expectDatabase = process.env.E2E_EXPECT_DATABASE === 'true';

class CapturingOtpSender implements OtpSender {
  readonly sent: OtpMessage[] = [];
  async send(message: OtpMessage): Promise<void> {
    this.sent.push(message);
  }
  codeFor(destination: string): string {
    return this.sent.findLast((m) => m.destination === destination)!.code;
  }
}

const uniqueRif = () => `J-${randomInt(10_000_000, 99_999_999)}-${randomInt(0, 9)}`;

let counter = 0;
/** A new independent driver's application: a different ID number and plate every time. */
const application = (over: Record<string, unknown> = {}) => {
  counter += 1;
  const letters = String.fromCharCode(65 + (counter % 26), 65 + ((counter * 7) % 26));
  return {
    mode: 'car',
    firstName: 'José',
    lastName: 'Rodríguez',
    documentType: 'V',
    documentNumber: `V-${randomInt(10_000_000, 30_000_000)}`,
    birthDate: '1990-04-21',
    state: 'Lara',
    city: 'Barquisimeto',
    vehicle: {
      plate: `${letters}${randomInt(100, 999)}${String.fromCharCode(65 + (counter % 26), 65 + ((counter * 3) % 26)).slice(0, 1)}${letters.slice(1)}`,
      make: 'Toyota',
      model: 'Corolla',
      year: 2015,
      color: 'Blanco',
    },
    ...over,
  };
};

describe.runIf(expectDatabase)('Independent drivers without e-mail (e2e)', () => {
  let app: NestExpressApplication;
  let storageDir: string;
  const otp = new CapturingOtpSender();
  const http = () => request(app.getHttpServer());
  beforeAll(async () => {
    storageDir = await mkdtemp(join(tmpdir(), 'vtp-assisted-'));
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

  const newUser = async () => {
    const email = `kyc-${randomUUID()}@example.com`;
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
    return { auth: `Bearer ${res.tokens.accessToken}`, user: res.user };
  };

  const reviewer = async () => {
    const staff = await newUser();
    await app
      .get(DatabaseService)
      .db.update(users)
      .set({ platformRole: 'reviewer' })
      .where(eq(users.id, staff.user.id));
    return staff;
  };

  /**
   * The platform's taxi line for independents (one per vehicle type): created by a platform admin,
   * or the one that already exists (another test or the sample data made it).
   */
  const independentTaxiLine = async () => {
    const admin = await newUser();
    await app
      .get(DatabaseService)
      .db.update(users)
      .set({ platformRole: 'admin' })
      .where(eq(users.id, admin.user.id));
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

  const createCode = (auth: string, over: Record<string, unknown> = {}) =>
    http()
      .post('/api/v1/admin/independent-access-codes')
      .set('Authorization', auth)
      .send({
        firstName: 'Pedro',
        lastName: 'Pérez',
        mode: 'car',
        documentType: 'V',
        documentNumber: `V-${randomInt(10_000_000, 30_000_000)}`,
        ...over,
      });

  const useCode = (code: string) =>
    http().post('/api/v1/auth/access-code').send({ code, client: 'transport', acceptTerms: true });

  it('staff create the account of a driver without e-mail, who then applies like anyone', async () => {
    const staff = await reviewer();
    await independentTaxiLine();
    const documentNumber = `V-${randomInt(10_000_000, 30_000_000)}`;

    // Only staff who review applications.
    const plain = await newUser();
    await createCode(plain.auth).expect(403);

    const made = (await createCode(staff.auth, { documentNumber }).expect(201))
      .body as CreatedIndependentAccessCode;
    expect(made).toMatchObject({ firstName: 'Pedro', mode: 'car', status: 'pending' });
    expect(made.code).toMatch(/^[A-Z2-9]{4}-[A-Z2-9]{4}$/);

    // A second code for the same person is refused until the first is used or revoked.
    expect((await createCode(staff.auth, { documentNumber }).expect(409)).body.error.reason).toBe(
      'ACCESS_CODE_PENDING',
    );

    const session = (await useCode(made.code).expect(200)).body as AuthResponse;
    const [account] = await app
      .get(DatabaseService)
      .db.select({ codeOnly: users.codeOnly })
      .from(users)
      .where(eq(users.id, session.user.id));
    expect(account?.codeOnly).toBe(true);
    // One use only.
    await useCode(made.code).expect(401);

    // The ID number is wiped from the code once it is used.
    const listed = (
      await http()
        .get('/api/v1/admin/independent-access-codes')
        .set('Authorization', staff.auth)
        .expect(200)
    ).body as { id: string; status: string }[];
    expect(listed.find((c) => c.id === made.id)?.status).toBe('used');

    // The driver applies with their own account (no e-mail).
    const auth = `Bearer ${session.tokens.accessToken}`;
    const mine = application({ documentNumber });
    await http().post('/api/v1/me/application').set('Authorization', auth).send(mine).expect(201);

    // Their ID number now has an open application: no second code, no second account.
    expect((await createCode(staff.auth, { documentNumber }).expect(409)).body.error.reason).toBe(
      'APPLICATION_DUPLICATE',
    );
    const other = await newUser();
    expect(
      (
        await http()
          .post('/api/v1/me/application')
          .set('Authorization', other.auth)
          .send(application({ documentNumber }))
          .expect(409)
      ).body.error.reason,
    ).toBe('APPLICATION_DUPLICATE');
    // The same plate with another ID number is refused too.
    expect(
      (
        await http()
          .post('/api/v1/me/application')
          .set('Authorization', other.auth)
          .send(application({ vehicle: mine.vehicle }))
          .expect(409)
      ).body.error.reason,
    ).toBe('APPLICATION_DUPLICATE');
    // A different person and plate goes through.
    await http()
      .post('/api/v1/me/application')
      .set('Authorization', other.auth)
      .send(application())
      .expect(201);
  });

  it('a revoked code cannot be used', async () => {
    const staff = await reviewer();
    await independentTaxiLine();
    const made = (await createCode(staff.auth).expect(201)).body as CreatedIndependentAccessCode;
    await http()
      .delete(`/api/v1/admin/independent-access-codes/${made.id}`)
      .set('Authorization', staff.auth)
      .expect(204);
    await useCode(made.code).expect(401);
    await http()
      .delete(`/api/v1/admin/independent-access-codes/${made.id}`)
      .set('Authorization', staff.auth)
      .expect(404);
  });

  it('a rejected application waits a week, and three rejections close the door', async () => {
    const driver = await newUser();
    const db = app.get(DatabaseService).db;
    const rejected = (daysAgo: number) =>
      db.insert(applications).values({
        userId: driver.user.id,
        status: 'rejected',
        desiredRole: 'driver',
        firstName: 'Luis',
        lastName: 'Gómez',
        documentType: 'V',
        documentNumber: `V-${randomInt(30_000_001, 40_000_000)}`,
        birthDate: '1985-01-01',
        reviewedAt: new Date(Date.now() - daysAgo * 24 * 3_600_000),
      });
    const send = () =>
      http().post('/api/v1/me/application').set('Authorization', driver.auth).send(application());

    await rejected(2);
    expect((await send().expect(409)).body.error.reason).toBe('APPLICATION_COOLDOWN');
    await db.delete(applications).where(eq(applications.userId, driver.user.id));

    await rejected(30);
    await send().expect(201);
    await db.delete(applications).where(eq(applications.userId, driver.user.id));

    await rejected(30);
    await rejected(40);
    await rejected(50);
    expect((await send().expect(409)).body.error.reason).toBe('APPLICATION_LIMIT');
  });
});
