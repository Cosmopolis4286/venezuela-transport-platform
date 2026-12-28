import {
  createHash,
  createSign,
  generateKeyPairSync,
  randomBytes,
  randomUUID,
  type KeyObject,
} from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import type {
  AuthResponse,
  PasskeyOptionsResponse,
  PasskeysResponse,
  PasskeyView,
} from '@vtp/shared-types';
import request from 'supertest';

const expectDatabase = process.env.E2E_EXPECT_DATABASE === 'true';
const PASSWORD = 'una-clave-larga-y-segura';
const ORIGIN = 'http://localhost:3000';
const RP_ID = 'localhost';

const b64 = (value: Buffer) => value.toString('base64url');
const sha256 = (value: Buffer | string) => createHash('sha256').update(value).digest();

/** The few CBOR shapes a WebAuthn attestation needs. */
function cbor(value: unknown): Buffer {
  const head = (major: number, length: number) => {
    if (length < 24) return Buffer.from([(major << 5) | length]);
    if (length < 256) return Buffer.from([(major << 5) | 24, length]);
    return Buffer.from([(major << 5) | 25, length >> 8, length & 255]);
  };
  if (typeof value === 'number') {
    return value >= 0 ? head(0, value) : head(1, -1 - value);
  }
  if (typeof value === 'string') {
    const bytes = Buffer.from(value);
    return Buffer.concat([head(3, bytes.length), bytes]);
  }
  if (Buffer.isBuffer(value)) return Buffer.concat([head(2, value.length), value]);
  const entries = Object.entries(value as Record<string, unknown>);
  return Buffer.concat([
    head(5, entries.length),
    ...entries.flatMap(([key, item]) => [
      cbor(/^-?\d+$/.test(key) ? Number(key) : key),
      cbor(item),
    ]),
  ]);
}

/** A software authenticator: an ES256 key that signs what a real device would. */
class FakeAuthenticator {
  readonly credentialId = randomBytes(32);
  private readonly privateKey: KeyObject;
  private readonly x: Buffer;
  private readonly y: Buffer;
  counter = 0;

  constructor() {
    const { publicKey, privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
    this.privateKey = privateKey;
    const jwk = publicKey.export({ format: 'jwk' });
    this.x = Buffer.from(jwk.x!, 'base64url');
    this.y = Buffer.from(jwk.y!, 'base64url');
  }

  private clientData(type: string, challenge: string) {
    return Buffer.from(JSON.stringify({ type, challenge, origin: ORIGIN, crossOrigin: false }));
  }

  create(challenge: string) {
    const cose = cbor({ 1: 2, 3: -7, '-1': 1, '-2': this.x, '-3': this.y });
    const idLength = Buffer.alloc(2);
    idLength.writeUInt16BE(this.credentialId.length);
    const counter = Buffer.alloc(4);
    const authData = Buffer.concat([
      sha256(RP_ID),
      Buffer.from([0x45]), // user present + user verified + attested credential data
      counter,
      Buffer.alloc(16),
      idLength,
      this.credentialId,
      cose,
    ]);
    return {
      id: b64(this.credentialId),
      rawId: b64(this.credentialId),
      type: 'public-key',
      response: {
        clientDataJSON: b64(this.clientData('webauthn.create', challenge)),
        attestationObject: b64(cbor({ fmt: 'none', attStmt: {}, authData })),
        transports: ['internal'],
      },
      clientExtensionResults: {},
    };
  }

  get(challenge: string, userHandle?: Buffer) {
    this.counter += 1;
    const counter = Buffer.alloc(4);
    counter.writeUInt32BE(this.counter);
    const authData = Buffer.concat([sha256(RP_ID), Buffer.from([0x05]), counter]);
    const clientDataJSON = this.clientData('webauthn.get', challenge);
    const signature = createSign('sha256')
      .update(Buffer.concat([authData, sha256(clientDataJSON)]))
      .sign(this.privateKey);
    return {
      id: b64(this.credentialId),
      rawId: b64(this.credentialId),
      type: 'public-key',
      response: {
        clientDataJSON: b64(clientDataJSON),
        authenticatorData: b64(authData),
        signature: b64(signature),
        ...(userHandle ? { userHandle: b64(userHandle) } : {}),
      },
      clientExtensionResults: {},
    };
  }
}

describe.runIf(expectDatabase)('Passkeys (e2e, ADR-356)', () => {
  let app: NestExpressApplication;
  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    process.env.AUTH_RATE_LIMIT_MAX = '1000';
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

  const bearer = (auth: AuthResponse) => `Bearer ${auth.tokens.accessToken}`;
  const challengeOf = (options: PasskeyOptionsResponse) => options.options.challenge as string;

  async function newAccount() {
    const email = `passkey-${randomUUID()}@example.com`;
    const res = await http()
      .post('/api/v1/auth/register')
      .send({
        email,
        password: PASSWORD,
        firstName: 'Ana',
        lastName: 'Pérez',
        client: 'web',
        acceptTerms: true,
      })
      .expect(201);
    return res.body as AuthResponse;
  }

  async function addPasskey(auth: AuthResponse, device: FakeAuthenticator, name?: string) {
    const options = (
      await http()
        .post('/api/v1/me/passkeys/options')
        .set('Authorization', bearer(auth))
        .expect(200)
    ).body as PasskeyOptionsResponse;
    return http()
      .post('/api/v1/me/passkeys')
      .set('Authorization', bearer(auth))
      .send({
        challengeId: options.challengeId,
        response: device.create(challengeOf(options)),
        name,
      });
  }

  it('adds a passkey, signs in with it and removes it', async () => {
    const auth = await newAccount();
    const device = new FakeAuthenticator();
    const list = () =>
      http().get('/api/v1/me/passkeys').set('Authorization', bearer(auth)).expect(200);
    expect((await list()).body).toMatchObject({ available: true, passkeys: [] });

    const addedRes = await addPasskey(auth, device, 'Mi teléfono');
    expect(addedRes.status).toBe(201);
    const added = addedRes.body as PasskeyView;
    expect(added.name).toBe('Mi teléfono');
    expect(((await list()).body as PasskeysResponse).passkeys).toHaveLength(1);

    // Sign in with no e-mail and no password: the device finds the passkey.
    const login = async (assertion: (challenge: string) => unknown) => {
      const options = (await http().post('/api/v1/auth/passkey/options').expect(200))
        .body as PasskeyOptionsResponse;
      return {
        options,
        res: http()
          .post('/api/v1/auth/passkey/verify')
          .send({
            challengeId: options.challengeId,
            response: assertion(challengeOf(options)),
            client: 'web',
          }),
      };
    };
    const first = await login((challenge) => device.get(challenge, Buffer.from(auth.user.id)));
    const signedIn = (await first.res.expect(200)).body as AuthResponse;
    expect(signedIn.user.id).toBe(auth.user.id);
    expect(signedIn.mfaRequired).toBeUndefined();
    await http().get('/api/v1/me').set('Authorization', bearer(signedIn)).expect(200);

    // The same answer cannot be used twice (the challenge is spent)…
    const replayed = await http()
      .post('/api/v1/auth/passkey/verify')
      .send({
        challengeId: first.options.challengeId,
        response: device.get(challengeOf(first.options)),
        client: 'web',
      })
      .expect(409);
    expect(replayed.body.error.reason).toBe('PASSKEY_INVALID');

    // …and a signature from another key is refused.
    const stranger = new FakeAuthenticator();
    Object.assign(stranger, { credentialId: device.credentialId });
    const forged = await login((challenge) => stranger.get(challenge));
    expect((await forged.res.expect(409)).body.error.reason).toBe('PASSKEY_INVALID');

    // A passkey that is not registered is refused too.
    const unknown = await login((challenge) => new FakeAuthenticator().get(challenge));
    await unknown.res.expect(409);

    await http()
      .delete(`/api/v1/me/passkeys/${added.id}`)
      .set('Authorization', bearer(auth))
      .expect(204);
    expect(((await list()).body as PasskeysResponse).passkeys).toHaveLength(0);
    const afterRemoval = await login((challenge) => device.get(challenge));
    await afterRemoval.res.expect(409);
  });

  it('refuses a registration answered for another challenge and other people’s passkeys', async () => {
    const auth = await newAccount();
    const other = await newAccount();
    const device = new FakeAuthenticator();
    const options = (
      await http()
        .post('/api/v1/me/passkeys/options')
        .set('Authorization', bearer(auth))
        .expect(200)
    ).body as PasskeyOptionsResponse;
    // The right challenge, answered by someone else's session.
    await http()
      .post('/api/v1/me/passkeys')
      .set('Authorization', bearer(other))
      .send({ challengeId: options.challengeId, response: device.create(challengeOf(options)) })
      .expect(409);
    // A signed challenge that does not match what the device signed.
    const again = (
      await http()
        .post('/api/v1/me/passkeys/options')
        .set('Authorization', bearer(auth))
        .expect(200)
    ).body as PasskeyOptionsResponse;
    const wrong = await http()
      .post('/api/v1/me/passkeys')
      .set('Authorization', bearer(auth))
      .send({
        challengeId: again.challengeId,
        response: device.create(randomBytes(16).toString('base64url')),
      })
      .expect(409);
    expect(wrong.body.error.reason).toBe('PASSKEY_INVALID');

    const mineRes = await addPasskey(auth, new FakeAuthenticator());
    expect(mineRes.status).toBe(201);
    const mine = mineRes.body as PasskeyView;
    await http()
      .delete(`/api/v1/me/passkeys/${mine.id}`)
      .set('Authorization', bearer(other))
      .expect(404);
  });
});
