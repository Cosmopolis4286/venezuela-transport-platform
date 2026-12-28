import { HttpStatus, Injectable } from '@nestjs/common';
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
  type AuthenticationResponseJSON,
  type RegistrationResponseJSON,
} from '@simplewebauthn/server';
import type {
  AuthClient,
  AuthResponse,
  PasskeyOptionsResponse,
  PasskeysResponse,
  PasskeyView,
} from '@vtp/shared-types';
import { and, asc, count, eq, gt, isNull, lt } from 'drizzle-orm';
import { ApiException } from '../../common/errors/api.exception.js';
import { AppConfigService } from '../../config/app-config.service.js';
import { DatabaseService } from '../../database/database.service.js';
import { AuditService } from '../audit/audit.service.js';
import { AuthService } from './auth.service.js';
import { passkeyChallenges, passkeys, users } from './identity.schema.js';
import type { Authenticated, RequestMeta } from './sessions.service.js';

const CHALLENGE_TTL_MS = 5 * 60_000;
export const MAX_PASSKEYS = 10;

const invalid = () =>
  ApiException.conflict('That passkey could not be verified', 'PASSKEY_INVALID');

const fromBase64Url = (value: string) => new Uint8Array(Buffer.from(value, 'base64url'));
const toBase64Url = (value: Uint8Array) => Buffer.from(value).toString('base64url');

/**
 * Passkeys (WebAuthn) as a way to sign in without a password or a code (ADR-355). Only public
 * keys are stored; each challenge is single-use and expires in 5 minutes. A passkey asks the
 * device for the person's fingerprint, face or PIN (`userVerification: required`), which is why a
 * passkey sign-in also counts as the second factor.
 */
@Injectable()
export class PasskeysService {
  constructor(
    private readonly database: DatabaseService,
    private readonly audit: AuditService,
    private readonly config: AppConfigService,
    private readonly auth: AuthService,
  ) {}

  /** The site's domain and the origins allowed to use passkeys; empty when not configured. */
  private settings(): { rpID: string; rpName: string; origins: string[] } {
    const development = this.config.get('NODE_ENV') !== 'production';
    const rpID = this.config.get('WEBAUTHN_RP_ID') || (development ? 'localhost' : '');
    const configured = this.config
      .get('WEBAUTHN_ORIGINS')
      .split(',')
      .map((origin) => origin.trim())
      .filter(Boolean);
    const origins =
      configured.length > 0 ? configured : development ? ['http://localhost:3000'] : [];
    return { rpID, rpName: this.config.get('WEBAUTHN_RP_NAME'), origins };
  }

  private requireSettings() {
    const settings = this.settings();
    if (!settings.rpID || settings.origins.length === 0) {
      throw new ApiException(
        'SERVICE_UNAVAILABLE',
        'Passkeys are not available on this server',
        HttpStatus.SERVICE_UNAVAILABLE,
      );
    }
    return settings;
  }

  async list(userId: string): Promise<PasskeysResponse> {
    const rows = await this.database.db
      .select()
      .from(passkeys)
      .where(eq(passkeys.userId, userId))
      .orderBy(asc(passkeys.createdAt));
    const settings = this.settings();
    return {
      available: Boolean(settings.rpID && settings.origins.length > 0),
      passkeys: rows.map((row): PasskeyView => ({
        id: row.id,
        name: row.name,
        createdAt: row.createdAt.toISOString(),
        lastUsedAt: row.lastUsedAt?.toISOString() ?? null,
      })),
    };
  }

  private async newChallenge(
    purpose: 'register' | 'login',
    challenge: string,
    userId: string | null,
  ): Promise<string> {
    // Old ones are dropped as new ones come in, so the table does not grow.
    await this.database.db
      .delete(passkeyChallenges)
      .where(lt(passkeyChallenges.expiresAt, new Date()));
    const [row] = await this.database.db
      .insert(passkeyChallenges)
      .values({ purpose, challenge, userId, expiresAt: new Date(Date.now() + CHALLENGE_TTL_MS) })
      .returning({ id: passkeyChallenges.id });
    return row!.id;
  }

  /** The challenge, marked as used so it cannot be replayed; invalid if unknown, used or expired. */
  private async consumeChallenge(
    id: string,
    purpose: 'register' | 'login',
    userId: string | null,
  ): Promise<string> {
    const [row] = await this.database.db
      .update(passkeyChallenges)
      .set({ consumedAt: new Date() })
      .where(
        and(
          eq(passkeyChallenges.id, id),
          eq(passkeyChallenges.purpose, purpose),
          isNull(passkeyChallenges.consumedAt),
          gt(passkeyChallenges.expiresAt, new Date()),
          userId ? eq(passkeyChallenges.userId, userId) : isNull(passkeyChallenges.userId),
        ),
      )
      .returning({ challenge: passkeyChallenges.challenge });
    if (!row) throw invalid();
    return row.challenge;
  }

  async registrationOptions(auth: Authenticated): Promise<PasskeyOptionsResponse> {
    const { rpID, rpName } = this.requireSettings();
    const existing = await this.database.db
      .select({ credentialId: passkeys.credentialId, transports: passkeys.transports })
      .from(passkeys)
      .where(eq(passkeys.userId, auth.user.id));
    if (existing.length >= MAX_PASSKEYS) {
      throw ApiException.conflict('Too many passkeys', 'PASSKEY_LIMIT');
    }
    const options = await generateRegistrationOptions({
      rpName,
      rpID,
      userName: auth.user.email ?? auth.user.phone ?? auth.user.id,
      userDisplayName:
        [auth.user.firstName, auth.user.lastName].filter(Boolean).join(' ') || undefined,
      userID: new TextEncoder().encode(auth.user.id),
      excludeCredentials: existing.map((row) => ({
        id: row.credentialId,
        transports: row.transports ? row.transports.split(',') : undefined,
      })),
      // A discoverable credential that always checks the person (fingerprint, face or PIN).
      authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
    });
    const challengeId = await this.newChallenge('register', options.challenge, auth.user.id);
    return { challengeId, options: options as unknown as Record<string, unknown> };
  }

  async register(
    auth: Authenticated,
    input: { challengeId: string; response: Record<string, unknown>; name?: string },
    meta: RequestMeta,
  ): Promise<PasskeyView> {
    const { rpID, origins } = this.requireSettings();
    const expectedChallenge = await this.consumeChallenge(
      input.challengeId,
      'register',
      auth.user.id,
    );
    let verified;
    try {
      verified = await verifyRegistrationResponse({
        response: input.response as unknown as RegistrationResponseJSON,
        expectedChallenge,
        expectedOrigin: origins,
        expectedRPID: rpID,
        requireUserVerification: true,
      });
    } catch {
      throw invalid();
    }
    if (!verified.verified) throw invalid();
    const { credential } = verified.registrationInfo;
    const [total] = await this.database.db
      .select({ total: count() })
      .from(passkeys)
      .where(eq(passkeys.userId, auth.user.id));
    if ((total?.total ?? 0) >= MAX_PASSKEYS) {
      throw ApiException.conflict('Too many passkeys', 'PASSKEY_LIMIT');
    }
    const name = (input.name ?? '').trim().slice(0, 60) || 'Llave de acceso';
    const [row] = await this.database.db
      .insert(passkeys)
      .values({
        userId: auth.user.id,
        credentialId: credential.id,
        publicKey: toBase64Url(credential.publicKey),
        counter: credential.counter,
        transports: credential.transports?.join(',') ?? null,
        name,
      })
      .onConflictDoNothing()
      .returning();
    if (!row) throw invalid();
    await this.audit.record({
      action: 'auth.passkey.added',
      actorUserId: auth.user.id,
      targetType: 'passkey',
      targetId: row.id,
      ip: meta.ip,
    });
    return {
      id: row.id,
      name: row.name,
      createdAt: row.createdAt.toISOString(),
      lastUsedAt: null,
    };
  }

  async remove(auth: Authenticated, id: string, meta: RequestMeta): Promise<boolean> {
    const removed = await this.database.db
      .delete(passkeys)
      .where(and(eq(passkeys.id, id), eq(passkeys.userId, auth.user.id)))
      .returning({ id: passkeys.id });
    if (removed.length === 0) return false;
    await this.audit.record({
      action: 'auth.passkey.removed',
      actorUserId: auth.user.id,
      targetType: 'passkey',
      targetId: id,
      ip: meta.ip,
    });
    return true;
  }

  /** Sign-in options without naming anyone: the device offers the passkeys it holds for this site. */
  async loginOptions(): Promise<PasskeyOptionsResponse> {
    const { rpID } = this.requireSettings();
    const options = await generateAuthenticationOptions({ rpID, userVerification: 'required' });
    const challengeId = await this.newChallenge('login', options.challenge, null);
    return { challengeId, options: options as unknown as Record<string, unknown> };
  }

  async login(
    input: { challengeId: string; response: Record<string, unknown>; client: AuthClient },
    meta: RequestMeta,
  ): Promise<AuthResponse> {
    const { rpID, origins } = this.requireSettings();
    const expectedChallenge = await this.consumeChallenge(input.challengeId, 'login', null);
    const response = input.response as unknown as AuthenticationResponseJSON;
    const [row] = await this.database.db
      .select({ passkey: passkeys, user: users })
      .from(passkeys)
      .innerJoin(users, eq(users.id, passkeys.userId))
      .where(eq(passkeys.credentialId, String(response.id ?? '')))
      .limit(1);
    if (!row) throw invalid();
    let verified;
    try {
      verified = await verifyAuthenticationResponse({
        response,
        expectedChallenge,
        expectedOrigin: origins,
        expectedRPID: rpID,
        requireUserVerification: true,
        credential: {
          id: row.passkey.credentialId,
          publicKey: fromBase64Url(row.passkey.publicKey),
          counter: row.passkey.counter,
          transports: row.passkey.transports?.split(',') as never,
        },
      });
    } catch {
      await this.audit.record({
        action: 'auth.passkey.failed',
        actorUserId: row.user.id,
        ip: meta.ip,
      });
      throw invalid();
    }
    if (!verified.verified) throw invalid();
    await this.database.db
      .update(passkeys)
      .set({ counter: verified.authenticationInfo.newCounter, lastUsedAt: new Date() })
      .where(eq(passkeys.id, row.passkey.id));
    return this.auth.signInWithPasskey(row.user, input.client, meta);
  }
}
