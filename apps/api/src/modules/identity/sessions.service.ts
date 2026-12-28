import { Injectable } from '@nestjs/common';
import type { AccountSession, AuthClient, AuthTokens } from '@vtp/shared-types';
import { and, count, desc, eq, gt, inArray, isNull, ne } from 'drizzle-orm';
import { ApiException } from '../../common/errors/api.exception.js';
import { AppConfigService } from '../../config/app-config.service.js';
import { DatabaseService } from '../../database/database.service.js';
import { AuditService } from '../audit/audit.service.js';
import { pushDevices } from '../notifications/notifications.schema.js';
import { TokenService } from './crypto/token.service.js';
import { sessions, users, type Session, type User } from './identity.schema.js';

export interface RequestMeta {
  ip?: string | null;
  userAgent?: string | null;
}

export interface Authenticated {
  user: User;
  session: Session;
}

/** Avoid a database write on every request: only bump last_used_at once per minute. */
const LAST_USED_RESOLUTION_MS = 60_000;

@Injectable()
export class SessionsService {
  constructor(
    private readonly database: DatabaseService,
    private readonly tokens: TokenService,
    private readonly config: AppConfigService,
    private readonly audit: AuditService,
  ) {}

  async create(
    userId: string,
    client: AuthClient,
    meta: RequestMeta,
    /** The sign-in already was strong enough to count as the second factor (a passkey, ADR-357). */
    mfaVerified = false,
  ): Promise<AuthTokens> {
    const issued = this.issueTokens();
    await this.database.db.insert(sessions).values({
      userId,
      client,
      accessTokenHash: this.tokens.hash(issued.tokens.accessToken),
      accessExpiresAt: issued.accessExpiresAt,
      refreshTokenHash: this.tokens.hash(issued.tokens.refreshToken),
      refreshExpiresAt: issued.refreshExpiresAt,
      userAgent: meta.userAgent?.slice(0, 255) ?? null,
      ip: meta.ip ?? null,
      mfaVerifiedAt: mfaVerified ? new Date() : null,
    });
    return issued.tokens;
  }

  /** Resolves a bearer access token, or null if unknown, expired, revoked or the user is suspended. */
  async authenticate(accessToken: string): Promise<Authenticated | null> {
    const now = new Date();
    const [row] = await this.database.db
      .select({ session: sessions, user: users })
      .from(sessions)
      .innerJoin(users, eq(users.id, sessions.userId))
      .where(
        and(
          eq(sessions.accessTokenHash, this.tokens.hash(accessToken)),
          isNull(sessions.revokedAt),
          gt(sessions.accessExpiresAt, now),
          eq(users.status, 'active'),
        ),
      )
      .limit(1);
    if (!row) return null;

    if (now.getTime() - row.session.lastUsedAt.getTime() > LAST_USED_RESOLUTION_MS) {
      await this.database.db
        .update(sessions)
        .set({ lastUsedAt: now })
        .where(eq(sessions.id, row.session.id));
    }
    return row;
  }

  /**
   * Rotates both tokens. Presenting an already-rotated refresh token revokes the session:
   * either it was stolen or the client refreshed twice. Clients must serialize refresh calls.
   */
  async refresh(
    refreshToken: string,
    meta: RequestMeta,
  ): Promise<{ user: User; tokens: AuthTokens }> {
    const db = this.database.db;
    const hash = this.tokens.hash(refreshToken);
    const now = new Date();

    const [current] = await db
      .select({ session: sessions, user: users })
      .from(sessions)
      .innerJoin(users, eq(users.id, sessions.userId))
      .where(eq(sessions.refreshTokenHash, hash))
      .limit(1);

    if (!current) {
      const [replayed] = await db
        .select()
        .from(sessions)
        .where(and(eq(sessions.previousRefreshTokenHash, hash), isNull(sessions.revokedAt)))
        .limit(1);
      if (replayed) {
        await this.revoke(replayed.id, 'refresh_token_reuse');
        await this.audit.record({
          action: 'auth.refresh.reuse_detected',
          actorUserId: replayed.userId,
          targetType: 'session',
          targetId: replayed.id,
          ip: meta.ip,
        });
      }
      throw ApiException.sessionExpired();
    }

    const { session, user } = current;
    if (session.revokedAt || session.refreshExpiresAt <= now || user.status !== 'active') {
      throw ApiException.sessionExpired();
    }

    const issued = this.issueTokens();
    const [rotated] = await db
      .update(sessions)
      .set({
        accessTokenHash: this.tokens.hash(issued.tokens.accessToken),
        accessExpiresAt: issued.accessExpiresAt,
        refreshTokenHash: this.tokens.hash(issued.tokens.refreshToken),
        previousRefreshTokenHash: hash,
        refreshExpiresAt: issued.refreshExpiresAt,
        lastUsedAt: now,
        ip: meta.ip ?? session.ip,
      })
      // Only the first of two concurrent refreshes wins; the other sees no row.
      .where(and(eq(sessions.id, session.id), eq(sessions.refreshTokenHash, hash)))
      .returning({ id: sessions.id });
    if (!rotated) throw ApiException.sessionExpired();
    return { user, tokens: issued.tokens };
  }

  /** Signs a user out everywhere (after a password reset). */
  async revokeAll(userId: string, reason: string): Promise<void> {
    await this.database.db.transaction(async (tx) => {
      await tx
        .update(sessions)
        .set({ revokedAt: new Date(), revokedReason: reason })
        .where(and(eq(sessions.userId, userId), isNull(sessions.revokedAt)));
      // Their phones stop getting notices: a device registered in a session is tied to it.
      await tx.delete(pushDevices).where(eq(pushDevices.userId, userId));
    });
  }

  /** The open sessions of an account, most recently used first. */
  /**
   * Whether this account has signed in before and, if so, from this same browser or app (same
   * User-Agent). Used to warn about a device it had not used (ADR-350).
   */
  async deviceHistory(
    userId: string,
    userAgent: string | null | undefined,
  ): Promise<{ hasHistory: boolean; seen: boolean }> {
    const agent = userAgent?.slice(0, 255) ?? null;
    const [all] = await this.database.db
      .select({ total: count() })
      .from(sessions)
      .where(eq(sessions.userId, userId));
    if (!all || all.total === 0) return { hasHistory: false, seen: false };
    if (!agent) return { hasHistory: true, seen: false };
    const [same] = await this.database.db
      .select({ total: count() })
      .from(sessions)
      .where(and(eq(sessions.userId, userId), eq(sessions.userAgent, agent)));
    return { hasHistory: true, seen: (same?.total ?? 0) > 0 };
  }

  async listActive(userId: string, currentSessionId: string): Promise<AccountSession[]> {
    const rows = await this.database.db
      .select()
      .from(sessions)
      .where(
        and(
          eq(sessions.userId, userId),
          isNull(sessions.revokedAt),
          gt(sessions.refreshExpiresAt, new Date()),
        ),
      )
      .orderBy(desc(sessions.lastUsedAt))
      .limit(50);
    return rows.map((row) => ({
      id: row.id,
      client: row.client,
      userAgent: row.userAgent,
      ip: row.ip,
      createdAt: row.createdAt.toISOString(),
      lastUsedAt: row.lastUsedAt.toISOString(),
      current: row.id === currentSessionId,
    }));
  }

  /** Signs out every session of the account except one (a password change, "close the others"). */
  async revokeOthers(userId: string, keepSessionId: string, reason: string): Promise<number> {
    return this.database.db.transaction(async (tx) => {
      const closed = await tx
        .update(sessions)
        .set({ revokedAt: new Date(), revokedReason: reason })
        .where(
          and(
            eq(sessions.userId, userId),
            ne(sessions.id, keepSessionId),
            isNull(sessions.revokedAt),
          ),
        )
        .returning({ id: sessions.id });
      const ids = closed.map((row) => row.id);
      if (ids.length > 0) {
        await tx.delete(pushDevices).where(inArray(pushDevices.sessionId, ids));
      }
      return ids.length;
    });
  }

  /** Closes one session of that account; `false` when it is not theirs or already closed. */
  async revokeOwn(userId: string, sessionId: string, reason: string): Promise<boolean> {
    return this.database.db.transaction(async (tx) => {
      const [closed] = await tx
        .update(sessions)
        .set({ revokedAt: new Date(), revokedReason: reason })
        .where(
          and(eq(sessions.id, sessionId), eq(sessions.userId, userId), isNull(sessions.revokedAt)),
        )
        .returning({ id: sessions.id });
      if (closed) await tx.delete(pushDevices).where(eq(pushDevices.sessionId, sessionId));
      return closed !== undefined;
    });
  }

  async revoke(sessionId: string, reason: string): Promise<void> {
    await this.database.db.transaction(async (tx) => {
      await tx
        .update(sessions)
        .set({ revokedAt: new Date(), revokedReason: reason })
        .where(and(eq(sessions.id, sessionId), isNull(sessions.revokedAt)));
      await tx.delete(pushDevices).where(eq(pushDevices.sessionId, sessionId));
    });
  }

  private issueTokens() {
    const now = Date.now();
    const accessExpiresAt = new Date(
      now + this.config.get('AUTH_ACCESS_TOKEN_TTL_MINUTES') * 60_000,
    );
    const refreshExpiresAt = new Date(
      now + this.config.get('AUTH_REFRESH_TOKEN_TTL_DAYS') * 86_400_000,
    );
    const tokens: AuthTokens = {
      tokenType: 'Bearer',
      accessToken: this.tokens.generate('access'),
      accessTokenExpiresAt: accessExpiresAt.toISOString(),
      refreshToken: this.tokens.generate('refresh'),
      refreshTokenExpiresAt: refreshExpiresAt.toISOString(),
    };
    return { tokens, accessExpiresAt, refreshExpiresAt };
  }
}
