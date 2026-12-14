import { randomInt, randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import type {
  AuthResponse,
  FleetVehicle,
  VehicleInspection,
  VehicleQr,
  VehicleVerification,
} from '@vtp/shared-types';
import { eq, sql } from 'drizzle-orm';
import request from 'supertest';
import { DatabaseService } from '../src/database/database.service.js';
import { users } from '../src/modules/identity/identity.schema.js';
import { NotificationsService } from '../src/modules/notifications/notifications.service.js';
import { notifications } from '../src/modules/notifications/notifications.schema.js';
import { RetentionService } from '../src/modules/retention/retention.service.js';
import { memberships } from '../src/modules/organizations/organizations.schema.js';

const expectDatabase = process.env.E2E_EXPECT_DATABASE === 'true';
const PNG = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.from('inspection'),
]);

/** Vehicle QR stickers (ADR-088): state only, never permission. */
describe.runIf(expectDatabase)('Vehicle QR (e2e)', () => {
  let app: NestExpressApplication;
  const http = () => request(app.getHttpServer());
  const run = randomUUID().slice(0, 8);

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

  const register = async (name: string) => {
    const body = (
      await http()
        .post('/api/v1/auth/register')
        .send({
          email: `veh-${name}-${run}@example.test`,
          password: 'una frase larga de prueba',
          firstName: name,
          lastName: 'Prueba',
          client: 'web',
          acceptTerms: true,
        })
        .expect(201)
    ).body as AuthResponse;
    return { ...body, auth: `Bearer ${body.tokens.accessToken}` };
  };

  it('prints a random sticker, shows state without document numbers, and rotates', async () => {
    const db = app.get(DatabaseService).db;
    const admin = await register('admin');
    const owner = await register('dueno');
    const other = await register('otro');
    const driver = await register('chofer');
    const dispatcher = await register('despacho');
    const inspector = await register('inspector');
    await db.update(users).set({ platformRole: 'admin' }).where(eq(users.id, admin.user.id));

    const makeOrg = async (who: { auth: string }, name: string, type = 'bus_company') => {
      const { organization } = (
        await http()
          .post('/api/v1/organizations')
          .set('Authorization', who.auth)
          .send({
            type,
            legalName: `${name} ${run}`,
            rif: `J-${randomInt(10_000_000, 99_999_999)}-3`,
          })
          .expect(201)
      ).body as { organization: { id: string } };
      await http()
        .post(`/api/v1/admin/organizations/${organization.id}/review`)
        .set('Authorization', admin.auth)
        .send({ decision: 'approve' })
        .expect(200);
      return organization.id;
    };
    const orgId = await makeOrg(owner, 'Línea Vehículos');
    const otherOrgId = await makeOrg(other, 'Otra Línea');
    const terminal = await register('terminal');
    const terminalId = await makeOrg(terminal, 'Terminal Central', 'terminal');
    await db.insert(memberships).values([
      { organizationId: orgId, userId: driver.user.id, role: 'driver' },
      { organizationId: orgId, userId: dispatcher.user.id, role: 'dispatcher' },
      { organizationId: orgId, userId: inspector.user.id, role: 'inspector' },
    ]);
    const org = `/api/v1/organizations/${orgId}`;
    const vehicle = (
      await http()
        .post(`${org}/vehicles`)
        .set('Authorization', owner.auth)
        .send({ plate: `VQ${randomInt(100, 999)}AB` })
        .expect(201)
    ).body as FleetVehicle;
    await http()
      .put(`${org}/vehicles/${vehicle.id}/documents/insurance`)
      .set('Authorization', owner.auth)
      .send({ number: 'RCV-98765', expiresOn: '2035-01-01' })
      .expect(200);

    // --- Only the fleet manager prints; the sticker is the same until it is replaced.
    await http()
      .get(`${org}/credentials/vehicles/${vehicle.id}`)
      .set('Authorization', driver.auth)
      .expect(403);
    const sticker = (
      await http()
        .get(`${org}/credentials/vehicles/${vehicle.id}`)
        .set('Authorization', owner.auth)
        .expect(200)
    ).body as VehicleQr;
    expect(sticker.qr).toMatch(/^VTPV1\.[A-Za-z0-9_-]{32}$/);
    expect(sticker.qr).not.toContain(vehicle.id);
    expect(sticker.qr).not.toContain(vehicle.plate);
    const again = (
      await http()
        .get(`${org}/credentials/vehicles/${vehicle.id}`)
        .set('Authorization', owner.auth)
        .expect(200)
    ).body as VehicleQr;
    expect(again.qr).toBe(sticker.qr);

    // --- A driver reads it: state, papers' last days (no numbers) and who is assigned.
    const verify = (who: { auth: string }, qr: string, on = org) =>
      http().post(`${on}/credentials/vehicles/verify`).set('Authorization', who.auth).send({ qr });
    const seen = await verify(driver, sticker.qr).expect(200);
    expect(seen.body as VehicleVerification).toMatchObject({
      result: 'valid',
      plate: vehicle.plate,
      documents: [{ kind: 'insurance', expiresOn: '2035-01-01', status: 'valid' }],
      assignments: [],
    });
    expect(JSON.stringify(seen.body)).not.toContain('RCV-98765');
    await verify(dispatcher, sticker.qr).expect(403);

    // --- Platform staff (ADR-092) read any line's sticker; a plain user cannot.
    const platform = () =>
      http().post('/api/v1/admin/credentials/vehicles/verify').send({ qr: sticker.qr });
    await platform().set('Authorization', driver.auth).expect(403);
    const viaPlatform = await platform().set('Authorization', admin.auth).expect(200);
    expect(viaPlatform.body).toMatchObject({ result: 'valid', crossOrganization: true });
    await verify(other, sticker.qr, `/api/v1/organizations/${otherOrgId}`).expect(404);

    // --- The terminal reads only the lines linked to it (ADR-091): ask, accept, end.
    const linkPath = (id: string) => `/api/v1/organizations/${id}/terminal-links`;
    const linkUp = async (
      lineOwner: { auth: string },
      lineId: string,
      terminalOwner: { auth: string },
      terminalId: string,
    ) => {
      await http()
        .post(linkPath(lineId))
        .set('Authorization', lineOwner.auth)
        .send({ terminalOrganizationId: terminalId })
        .expect(201);
      const [pending] = (
        await http().get(linkPath(terminalId)).set('Authorization', terminalOwner.auth).expect(200)
      ).body as { id: string; status: string; line: { id: string } }[];
      expect(pending).toMatchObject({ status: 'pending', line: { id: lineId } });
      await http()
        .post(`${linkPath(terminalId)}/${pending!.id}/accept`)
        .set('Authorization', terminalOwner.auth)
        .expect(204);
      return pending!.id;
    };
    const terminalVerify = () =>
      verify(terminal, sticker.qr, `/api/v1/organizations/${terminalId}`);
    await terminalVerify().expect(404); // not linked yet
    await http()
      .post(linkPath(orgId))
      .set('Authorization', driver.auth)
      .send({ terminalOrganizationId: terminalId })
      .expect(403); // only who runs the line asks
    const linkId = await linkUp(owner, orgId, terminal, terminalId);
    // Each side hears about the change (ADR-091): the terminal of the request, the line of the answer.
    await app.get(NotificationsService).settled();
    const heard = async (who: { user: { id: string } }) =>
      (
        await db
          .select({ kind: notifications.kind })
          .from(notifications)
          .where(eq(notifications.userId, who.user.id))
      ).filter((n) => n.kind === 'terminal_link_changed').length;
    expect(await heard(terminal)).toBe(1);
    expect(await heard(owner)).toBe(1);
    expect(await heard(driver)).toBe(0);
    const viaTerminal = await terminalVerify().expect(200);
    expect(viaTerminal.body).toMatchObject({ result: 'valid', crossOrganization: true });
    expect(seen.body.crossOrganization).toBe(false);
    await http()
      .post(`/api/v1/organizations/${terminalId}/credentials/vehicles/inspections`)
      .set('Authorization', terminal.auth)
      .send({ qr: sticker.qr, outcome: 'passed' })
      .expect(404);
    // Another line is still not readable by this terminal, and ending the link closes it.
    await terminalVerify().expect(200);
    await http()
      .post(`${linkPath(orgId)}/${linkId}/end`)
      .set('Authorization', owner.auth)
      .expect(204);
    await terminalVerify().expect(404);
    await linkUp(owner, orgId, terminal, terminalId);
    await terminalVerify().expect(200);
    const dup = await http()
      .post(linkPath(orgId))
      .set('Authorization', owner.auth)
      .send({ terminalOrganizationId: terminalId })
      .expect(409);
    expect(dup.body.error).toMatchObject({ reason: 'TERMINAL_LINK_EXISTS' });
    await verify(driver, 'VTPV1.' + 'b'.repeat(32)).expect(404);
    await verify(driver, `VTPS1.${'b'.repeat(32)}`).expect(404);

    // --- Inspections (ADR-089): only inspectors and above record them, with the sticker.
    const inspect = (who: { auth: string }, body: object) =>
      http()
        .post(`${org}/credentials/vehicles/inspections`)
        .set('Authorization', who.auth)
        .send(body);
    await inspect(driver, { qr: sticker.qr, outcome: 'passed' }).expect(403);
    await inspect(inspector, { qr: 'VTPV1.' + 'c'.repeat(32), outcome: 'passed' }).expect(404);
    await inspect(inspector, { qr: sticker.qr, outcome: 'maybe' }).expect(400);
    await inspect(inspector, { qr: sticker.qr, outcome: 'passed', problems: ['wings'] }).expect(
      400,
    );
    const needs = await inspect(inspector, { qr: sticker.qr, outcome: 'failed' }).expect(409);
    expect(needs.body.error.reason).toBe('INSPECTION_NEEDS_DETAIL');
    expect((await verify(driver, sticker.qr).expect(200)).body.lastInspection).toBeNull();
    await inspect(inspector, { qr: sticker.qr, outcome: 'passed', problems: ['tires'] }).expect(
      201,
    );
    const found = (
      await inspect(inspector, {
        qr: sticker.qr,
        outcome: 'observations',
        problems: ['tires', 'tires', 'lights'],
        notes: ' Luz trasera rota ',
      }).expect(201)
    ).body as VehicleInspection;
    expect(found).toMatchObject({
      outcome: 'observations',
      problems: ['tires', 'lights'],
      notes: 'Luz trasera rota',
    });
    const history = (
      await http()
        .get(`${org}/credentials/vehicles/${vehicle.id}/inspections`)
        .set('Authorization', driver.auth)
        .expect(200)
    ).body as VehicleInspection[];
    // A pass records no problems; the newest is first; the inspector is named.
    expect(history.map((h) => h.outcome)).toEqual(['observations', 'passed']);
    expect(history[1]!.problems).toEqual([]);
    expect(history[0]!.inspectorName).toBe('inspector Prueba');
    await http()
      .get(`${org}/credentials/vehicles/${vehicle.id}/inspections`)
      .set('Authorization', dispatcher.auth)
      .expect(403);

    // --- Photos (ADR-103): the same inspector, in the minutes after, a few, by content.
    const photoUrl = `${org}/credentials/vehicles/inspections/${found.id}/photos`;
    const sendPhoto = (who: { auth: string }, file: Buffer = PNG, name = 'foto.png') =>
      http().post(photoUrl).set('Authorization', who.auth).attach('file', file, name);
    await sendPhoto(driver).expect(403);
    await http().post(photoUrl).set('Authorization', inspector.auth).expect(400);
    await sendPhoto(inspector, Buffer.from('%PDF-1.4 not a photo'), 'x.png').expect(400);
    const added = (await sendPhoto(inspector).expect(201)).body as { id: string };
    await sendPhoto(inspector).expect(201);
    await sendPhoto(inspector).expect(201);
    await sendPhoto(inspector).expect(201);
    const full = await sendPhoto(inspector).expect(409);
    expect(full.body.error.reason).toBe('INSPECTION_PHOTO_LIMIT');
    const withPhotos = (
      await http()
        .get(`${org}/credentials/vehicles/${vehicle.id}/inspections`)
        .set('Authorization', driver.auth)
        .expect(200)
    ).body as VehicleInspection[];
    expect(withPhotos[0]!.photoIds).toHaveLength(4);
    expect(withPhotos[0]!.photoIds[0]).toBe(added.id);
    expect(withPhotos[1]!.photoIds).toEqual([]);
    const image = await http()
      .get(`${photoUrl}/${added.id}`)
      .set('Authorization', driver.auth)
      .buffer(true)
      .parse((res, done) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk: Buffer) => chunks.push(chunk));
        res.on('end', () => done(null, Buffer.concat(chunks)));
      })
      .expect(200);
    expect(image.headers['content-type']).toContain('image/png');
    expect(image.headers['cache-control']).toContain('no-store');
    expect((image.body as Buffer).equals(PNG)).toBe(true);
    await http().get(`${photoUrl}/${added.id}`).set('Authorization', dispatcher.auth).expect(403);
    await http().get(`${photoUrl}/${randomUUID()}`).set('Authorization', driver.auth).expect(404);
    // Another organization cannot reach it, and nobody else adds photos to this inspection.
    await http()
      .get(
        `/api/v1/organizations/${terminalId}/credentials/vehicles/inspections/${found.id}/photos/${added.id}`,
      )
      .set('Authorization', terminal.auth)
      .expect(404);
    expect((await verify(driver, sticker.qr).expect(200)).body.lastInspection).toMatchObject({
      outcome: 'observations',
      problems: ['tires', 'lights'],
    });

    // After the window the inspection no longer takes photos.
    await db.execute(
      sql`update vehicle_inspections set created_at = now() - interval '2 hours' where id = ${found.id}`,
    );
    const closed = await sendPhoto(inspector).expect(409);
    expect(closed.body.error.reason).toBe('INSPECTION_PHOTO_CLOSED');
    // A year later the photos (files and rows) are purged; the inspection stays.
    await db.execute(
      sql`update vehicle_inspection_photos set created_at = now() - interval '400 days' where inspection_id = ${found.id}`,
    );
    const swept = await app.get(RetentionService).sweep();
    expect(swept.inspectionPhotos).toBeGreaterThanOrEqual(4);
    const after = (
      await http()
        .get(`${org}/credentials/vehicles/${vehicle.id}/inspections`)
        .set('Authorization', driver.auth)
        .expect(200)
    ).body as VehicleInspection[];
    expect(after.find((i) => i.id === found.id)).toMatchObject({ photoIds: [] });
    await http().get(`${photoUrl}/${added.id}`).set('Authorization', driver.auth).expect(404);

    // --- An expired paper, a deactivated vehicle, a replaced sticker.
    await db.execute(
      `update vehicle_documents set expires_on = '2020-01-01' where vehicle_id = '${vehicle.id}'` as never,
    );
    expect((await verify(driver, sticker.qr).expect(200)).body.result).toBe('documents_expired');
    await http()
      .patch(`${org}/vehicles/${vehicle.id}`)
      .set('Authorization', owner.auth)
      .send({ active: false })
      .expect(200);
    expect((await verify(driver, sticker.qr).expect(200)).body.result).toBe('inactive');
    const fresh = (
      await http()
        .post(`${org}/credentials/vehicles/${vehicle.id}/rotate`)
        .set('Authorization', owner.auth)
        .expect(201)
    ).body as VehicleQr;
    expect(fresh.qr).not.toBe(sticker.qr);
    expect((await verify(driver, sticker.qr).expect(200)).body.result).toBe('revoked');
    expect((await verify(driver, fresh.qr).expect(200)).body.result).toBe('inactive');
  });
});
