import { HttpStatus, Injectable } from '@nestjs/common';
import type { MfaRecoveryCodesResponse, MfaSetupResponse, MfaStatus } from '@vtp/shared-types';
import { and, count, eq, isNull } from 'drizzle-orm';
import { ApiException } from '../../common/errors/api.exception.js';
import { AppConfigService } from '../../config/app-config.service.js';
import { DatabaseService } from '../../database/database.service.js';
import { AuditService } from '../audit/audit.service.js';
import {
  buildOtpAuthUri,
  decryptTotpSecret,
  encryptTotpSecret,
  generateRecoveryCodes,
  generateTotpSecret,
  hashRecoveryCode,
  toBase32,
  verifyTotpCode,
} from './crypto/mfa-crypto.js';
import { mfaRecoveryCodes, sessions, users } from './identity.schema.js';
import type { Authenticated, RequestMeta } from './sessions.service.js';

const MAX_FAILURES = 5;
const FAILURE_WINDOW_MS = 15 * 60_000;
const FAILURE_ACTION = 'auth.mfa.failed';

/**
 * Two-step verification with an authenticator app (ADR-352): the secret is stored encrypted, the
 * session is unlocked with a 6-digit code or a one-time recovery code, and wrong codes are counted
 * per account so they cannot be guessed.
 */
@Injectable()
export class MfaService {
  constructor(
    private readonly database: DatabaseService,
    private readonly audit: AuditService,
    private readonly config: AppConfigService,
  ) {}

  private key(): Buffer | null {
    const value = this.config.get('MFA_ENCRYPTION_KEY');
    return value ? Buffer.from(value, 'base64') : null;
  }

  private requireKey(): Buffer {
    const key = this.key();
    if (key?.length !== 32) {
      throw new ApiException(
        'SERVICE_UNAVAILABLE',
        'Two-step verification is not available on this server',
        HttpStatus.SERVICE_UNAVAILABLE,
      );
    }
    return key;
  }

  async status(auth: Authenticated): Promise<MfaStatus> {
    const enabled = auth.user.mfaEnabledAt !== null;
    let recoveryCodesLeft = 0;
    if (enabled) {
      const [row] = await this.database.db
        .select({ total: count() })
        .from(mfaRecoveryCodes)
        .where(and(eq(mfaRecoveryCodes.userId, auth.user.id), isNull(mfaRecoveryCodes.usedAt)));
      recoveryCodesLeft = row?.total ?? 0;
    }
    return {
      available: this.key()?.length === 32,
      enabled,
      enabledAt: auth.user.mfaEnabledAt?.toISOString() ?? null,
      recoveryCodesLeft,
    };
  }

  /** Starts (or restarts) the enrolment: a new secret that does nothing until `enable` confirms it. */
  async setup(auth: Authenticated, meta: RequestMeta): Promise<MfaSetupResponse> {
    const key = this.requireKey();
    if (auth.user.mfaEnabledAt) {
      throw ApiException.conflict('Two-step verification is already on', 'MFA_ALREADY_ENABLED');
    }
    const secret = generateTotpSecret();
    await this.database.db
      .update(users)
      .set({ mfaSecretEncrypted: encryptTotpSecret(secret, key) })
      .where(eq(users.id, auth.user.id));
    await this.audit.record({
      action: 'auth.mfa.setup_started',
      actorUserId: auth.user.id,
      ip: meta.ip,
    });
    const account = auth.user.email ?? auth.user.phone ?? auth.user.id;
    return { secret: toBase32(secret), otpauthUrl: buildOtpAuthUri(secret, account, 'VTP') };
  }

  /** Confirms the secret with a first code, turns it on and gives the recovery codes (once). */
  async enable(
    auth: Authenticated,
    code: string,
    meta: RequestMeta,
  ): Promise<MfaRecoveryCodesResponse> {
    const key = this.requireKey();
    if (auth.user.mfaEnabledAt) {
      throw ApiException.conflict('Two-step verification is already on', 'MFA_ALREADY_ENABLED');
    }
    if (!auth.user.mfaSecretEncrypted) {
      throw ApiException.conflict('Start the set-up first', 'MFA_NOT_STARTED');
    }
    await this.assertNotLocked(auth.user.id);
    const secret = decryptTotpSecret(auth.user.mfaSecretEncrypted, key);
    if (!verifyTotpCode(secret, code)) await this.fail(auth.user.id, meta);
    await this.database.db
      .update(users)
      .set({ mfaEnabledAt: new Date() })
      .where(eq(users.id, auth.user.id));
    const recoveryCodes = await this.newRecoveryCodes(auth.user.id);
    // This session just proved it has the app.
    await this.unlock(auth.session.id);
    await this.audit.record({ action: 'auth.mfa.enabled', actorUserId: auth.user.id, ip: meta.ip });
    return { recoveryCodes };
  }

  /** Unlocks this session with a code from the app or a recovery code. */
  async verify(auth: Authenticated, code: string, meta: RequestMeta): Promise<void> {
    if (!auth.user.mfaEnabledAt) {
      throw ApiException.conflict('Two-step verification is not on', 'MFA_NOT_ENABLED');
    }
    await this.checkCode(auth, code, meta);
    await this.unlock(auth.session.id);
    await this.audit.record({
      action: 'auth.mfa.verified',
      actorUserId: auth.user.id,
      ip: meta.ip,
    });
  }

  /** Turns it off; asks for a code so a stolen session cannot do it alone. */
  async disable(auth: Authenticated, code: string, meta: RequestMeta): Promise<void> {
    if (!auth.user.mfaEnabledAt) {
      throw ApiException.conflict('Two-step verification is not on', 'MFA_NOT_ENABLED');
    }
    await this.checkCode(auth, code, meta);
    await this.database.db
      .update(users)
      .set({ mfaEnabledAt: null, mfaSecretEncrypted: null })
      .where(eq(users.id, auth.user.id));
    await this.database.db
      .delete(mfaRecoveryCodes)
      .where(eq(mfaRecoveryCodes.userId, auth.user.id));
    await this.audit.record({
      action: 'auth.mfa.disabled',
      actorUserId: auth.user.id,
      ip: meta.ip,
    });
  }

  /** Replaces the recovery codes with a fresh set (the old ones stop working). */
  async regenerateRecoveryCodes(
    auth: Authenticated,
    code: string,
    meta: RequestMeta,
  ): Promise<MfaRecoveryCodesResponse> {
    if (!auth.user.mfaEnabledAt) {
      throw ApiException.conflict('Two-step verification is not on', 'MFA_NOT_ENABLED');
    }
    await this.checkCode(auth, code, meta);
    const recoveryCodes = await this.newRecoveryCodes(auth.user.id);
    await this.audit.record({
      action: 'auth.mfa.recovery_codes_renewed',
      actorUserId: auth.user.id,
      ip: meta.ip,
    });
    return { recoveryCodes };
  }

  private async unlock(sessionId: string): Promise<void> {
    await this.database.db
      .update(sessions)
      .set({ mfaVerifiedAt: new Date() })
      .where(eq(sessions.id, sessionId));
  }

  private async newRecoveryCodes(userId: string): Promise<string[]> {
    const codes = generateRecoveryCodes(10);
    await this.database.db.transaction(async (tx) => {
      await tx.delete(mfaRecoveryCodes).where(eq(mfaRecoveryCodes.userId, userId));
      await tx
        .insert(mfaRecoveryCodes)
        .values(codes.map((code) => ({ userId, codeHash: hashRecoveryCode(code) })));
    });
    return codes;
  }

  /** A good app code or an unused recovery code (spent on use); otherwise it counts a failure. */
  private async checkCode(auth: Authenticated, code: string, meta: RequestMeta): Promise<void> {
    await this.assertNotLocked(auth.user.id);
    const key = this.requireKey();
    const trimmed = code.trim();
    if (/^\d{6}$/.test(trimmed) && auth.user.mfaSecretEncrypted) {
      if (verifyTotpCode(decryptTotpSecret(auth.user.mfaSecretEncrypted, key), trimmed)) return;
    } else if (/^[0-9a-fA-F]{5}(-?[0-9a-fA-F]{5}){3}$/.test(trimmed)) {
      const [spent] = await this.database.db
        .update(mfaRecoveryCodes)
        .set({ usedAt: new Date() })
        .where(
          and(
            eq(mfaRecoveryCodes.userId, auth.user.id),
            eq(mfaRecoveryCodes.codeHash, hashRecoveryCode(trimmed)),
            isNull(mfaRecoveryCodes.usedAt),
          ),
        )
        .returning({ id: mfaRecoveryCodes.id });
      if (spent) {
        await this.audit.record({
          action: 'auth.mfa.recovery_code_used',
          actorUserId: auth.user.id,
          ip: meta.ip,
        });
        return;
      }
    }
    await this.fail(auth.user.id, meta);
  }

  private async assertNotLocked(userId: string): Promise<void> {
    const window = {
      actions: [FAILURE_ACTION],
      targetId: userId,
      since: new Date(Date.now() - FAILURE_WINDOW_MS),
    };
    if ((await this.audit.countRecent(window)) < MAX_FAILURES) return;
    const oldest = await this.audit.oldestRecent(window);
    const retryAfterSeconds = Math.max(
      1,
      Math.ceil(((oldest?.getTime() ?? Date.now()) + FAILURE_WINDOW_MS - Date.now()) / 1000),
    );
    throw new ApiException(
      'RATE_LIMITED',
      'Too many wrong codes, try again in a few minutes',
      HttpStatus.TOO_MANY_REQUESTS,
      undefined,
      { retryAfterSeconds },
    );
  }

  private async fail(userId: string, meta: RequestMeta): Promise<never> {
    await this.audit.record({
      action: FAILURE_ACTION,
      actorUserId: userId,
      targetType: 'user',
      targetId: userId,
      ip: meta.ip,
    });
    throw ApiException.conflict('That code is not correct', 'MFA_CODE_INVALID');
  }
}
