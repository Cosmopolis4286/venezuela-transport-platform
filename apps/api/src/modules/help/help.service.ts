import {
  HttpStatus,
  Injectable,
  Logger,
  NotFoundException,
  type BeforeApplicationShutdown,
  type OnApplicationBootstrap,
} from '@nestjs/common';
import {
  HELP_AUDIENCES,
  HELP_BODY_MAX,
  HELP_DEFAULTS,
  HELP_TITLE_MAX,
  LOCALES,
  pickHelpText,
  type AdminHelpEntry,
  type HelpAudience,
  type HelpContent,
  type HelpEntry,
  type HelpEntryDraft,
  type HelpEntryState,
  type HelpPreviewEntry,
  type HelpKind,
  type Locale,
} from '@vtp/shared-types';
import { and, asc, count, eq, isNull, lte, ne, sql } from 'drizzle-orm';
import { ApiException } from '../../common/errors/api.exception.js';
import { DatabaseService } from '../../database/database.service.js';
import { AuditService } from '../audit/audit.service.js';
import { users } from '../identity/identity.schema.js';
import type { Authenticated, RequestMeta } from '../identity/sessions.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { memberships } from '../organizations/organizations.schema.js';
import type { HelpEntryDto } from './help.dto.js';
import { helpEntries } from './help.schema.js';

const invalid = (message: string) =>
  new ApiException('VALIDATION_FAILED', message, HttpStatus.BAD_REQUEST);

type Row = typeof helpEntries.$inferSelect;

/** Help center content: public per audience and language, and the admin's editor (ADR-172). */
@Injectable()
export class HelpService implements OnApplicationBootstrap, BeforeApplicationShutdown {
  private readonly logger = new Logger(HelpService.name);
  private sweeper?: NodeJS.Timeout;

  constructor(
    private readonly database: DatabaseService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
  ) {}

  /** News scheduled for a time go live (and are announced) without anyone saving again. */
  onApplicationBootstrap(): void {
    if (process.env.NODE_ENV === 'test') return;
    this.sweeper = setInterval(() => {
      this.announceDue().catch((error: unknown) =>
        this.logger.error(`News announcement failed: ${(error as Error).message}`),
      );
    }, 60_000);
    this.sweeper.unref();
  }

  beforeApplicationShutdown(): void {
    clearInterval(this.sweeper);
  }

  /**
   * What an app shows. Until the platform saves its first entry the built-in content is served,
   * so the help center is never empty.
   */
  async list(audience: HelpAudience, locale: Locale): Promise<HelpEntry[]> {
    const [counted] = await this.database.db.select({ total: count() }).from(helpEntries);
    const total = counted?.total ?? 0;
    const drafts: { id: string; draft: HelpEntryDraft }[] = total
      ? (await this.rows()).map((row) => ({ id: row.id, draft: this.draft(row) }))
      : HELP_DEFAULTS.map((draft, i) => ({ id: `default-${i}`, draft }));
    const entries: HelpEntry[] = [];
    for (const { id, draft } of drafts) {
      if (!this.isLive(draft) || !draft.audiences.includes(audience)) continue;
      const text = pickHelpText(draft.content, locale);
      if (text) {
        entries.push({
          id,
          kind: draft.kind,
          title: text.title,
          body: text.body,
          date: draft.date,
        });
      }
    }
    return entries;
  }

  /**
   * An audience's help as it will look, with the drafts and the scheduled ones marked, so the
   * platform can check each group's page before publishing (ADR-249).
   */
  async preview(audience: HelpAudience, locale: Locale): Promise<HelpPreviewEntry[]> {
    const [counted] = await this.database.db.select({ total: count() }).from(helpEntries);
    const rows = counted?.total ? await this.rows() : [];
    const items = rows.length
      ? rows.map((row) => ({ id: row.id, draft: this.draft(row) }))
      : HELP_DEFAULTS.map((draft, i) => ({ id: `default-${i}`, draft }));
    const entries: HelpPreviewEntry[] = [];
    for (const { id, draft } of items) {
      if (!draft.audiences.includes(audience)) continue;
      const text = pickHelpText(draft.content, locale);
      if (!text) continue;
      entries.push({
        id,
        kind: draft.kind,
        title: text.title,
        body: text.body,
        date: draft.date,
        state: this.stateOf(draft),
        publishAt: draft.publishAt ?? null,
      });
    }
    return entries;
  }

  async adminList(): Promise<AdminHelpEntry[]> {
    return (await this.rows()).map((row) => this.admin(row));
  }

  async create(
    input: HelpEntryDto,
    auth: Authenticated,
    meta: RequestMeta,
  ): Promise<AdminHelpEntry> {
    const draft = this.clean(input);
    const [last] = await this.database.db
      .select({ max: sql<number>`coalesce(max(${helpEntries.position}), 0)` })
      .from(helpEntries);
    const [row] = await this.database.db
      .insert(helpEntries)
      .values({ ...draft, position: (last?.max ?? 0) + 1 })
      .returning();
    await this.record('help.created', row!.id, auth, meta);
    await this.announce(row!);
    return this.admin((await this.row(row!.id)) ?? row!);
  }

  async update(
    id: string,
    input: HelpEntryDto,
    auth: Authenticated,
    meta: RequestMeta,
  ): Promise<AdminHelpEntry> {
    const [row] = await this.database.db
      .update(helpEntries)
      .set({ ...this.clean(input), updatedAt: new Date() })
      .where(eq(helpEntries.id, id))
      .returning();
    if (!row) throw new NotFoundException('Help entry not found');
    await this.record('help.updated', id, auth, meta);
    await this.announce(row);
    return this.admin((await this.row(id)) ?? row);
  }

  async remove(id: string, auth: Authenticated, meta: RequestMeta): Promise<void> {
    const deleted = await this.database.db
      .delete(helpEntries)
      .where(eq(helpEntries.id, id))
      .returning({ id: helpEntries.id });
    if (!deleted.length) throw new NotFoundException('Help entry not found');
    await this.record('help.deleted', id, auth, meta);
  }

  /** Copies the built-in content into the table so it can be edited; only while the table is empty. */
  async seedDefaults(auth: Authenticated, meta: RequestMeta): Promise<AdminHelpEntry[]> {
    await this.database.db.transaction(async (tx) => {
      await tx.execute(sql`lock table help_entries in exclusive mode`);
      const [counted] = await tx.select({ total: count() }).from(helpEntries);
      if (counted?.total) throw ApiException.conflict('The help center already has entries');
      await tx.insert(helpEntries).values(
        HELP_DEFAULTS.map(({ publishAt: _at, notify: _n, ...draft }, i) => ({
          ...draft,
          position: i + 1,
        })),
      );
    });
    await this.record('help.seeded', null, auth, meta);
    return this.adminList();
  }

  private async row(id: string): Promise<Row | undefined> {
    const [row] = await this.database.db.select().from(helpEntries).where(eq(helpEntries.id, id));
    return row;
  }

  private isLive(
    draft: Pick<HelpEntryDraft, 'published' | 'publishAt'>,
    now = new Date(),
  ): boolean {
    return draft.published && (!draft.publishAt || new Date(draft.publishAt) <= now);
  }

  private stateOf(draft: HelpEntryDraft): HelpEntryState {
    return !draft.published ? 'draft' : this.isLive(draft) ? 'live' : 'scheduled';
  }

  /** Sends the ones whose time came and that were not announced yet (every minute). */
  async announceDue(): Promise<number> {
    const due = await this.database.db
      .select()
      .from(helpEntries)
      .where(
        and(
          eq(helpEntries.kind, 'news'),
          eq(helpEntries.published, true),
          eq(helpEntries.notify, true),
          isNull(helpEntries.notifiedAt),
          lte(sql`coalesce(${helpEntries.publishAt}, now())`, sql`now()`),
        ),
      );
    for (const row of due) await this.announce(row);
    return due.length;
  }

  /**
   * Tells the audience in the bell, once per entry (`notifiedAt` is claimed first, so two API
   * instances or a later edit never repeat it). Everyone gets one notice: work accounts in the
   * transport app, the rest in the passenger one. Never inside a transaction (ADR-026).
   */
  private async announce(row: Row): Promise<void> {
    const draft = this.draft(row);
    if (row.kind !== 'news' || !row.notify || row.notifiedAt || !this.isLive(draft)) return;
    const [claimed] = await this.database.db
      .update(helpEntries)
      .set({ notifiedAt: new Date() })
      .where(and(eq(helpEntries.id, row.id), isNull(helpEntries.notifiedAt)))
      .returning({ id: helpEntries.id });
    if (!claimed) return;
    const { transport, passenger } = await this.recipients(draft.audiences);
    const send = (userIds: string[], app: 'transport' | 'passenger') => {
      for (let i = 0; i < userIds.length; i += 500) {
        this.notifications.send({
          kind: 'help_news',
          userIds: userIds.slice(i, i + 500),
          app,
          text: (m, locale) =>
            m.helpNews(pickHelpText(draft.content, locale)?.title ?? draft.content.es?.title ?? ''),
          reference: { key: 'helpEntryId', id: row.id },
        });
      }
    };
    send(transport, 'transport');
    send(passenger, 'passenger');
  }

  private async recipients(
    audiences: HelpAudience[],
  ): Promise<{ transport: string[]; passenger: string[] }> {
    const db = this.database.db;
    const transport = new Set<string>();
    if (audiences.includes('driver')) {
      const rows = await db
        .selectDistinct({ id: memberships.userId })
        .from(memberships)
        .where(eq(memberships.role, 'driver'));
      for (const r of rows) transport.add(r.id);
    }
    if (audiences.includes('organization')) {
      const rows = await db
        .selectDistinct({ id: memberships.userId })
        .from(memberships)
        .where(ne(memberships.role, 'driver'));
      for (const r of rows) transport.add(r.id);
    }
    const passenger: string[] = [];
    if (audiences.includes('passenger')) {
      const rows = await db
        .select({ id: users.id })
        .from(users)
        .where(and(eq(users.status, 'active'), eq(users.guest, false)));
      for (const r of rows) if (!transport.has(r.id)) passenger.push(r.id);
    }
    return { transport: [...transport], passenger };
  }

  private rows(): Promise<Row[]> {
    return this.database.db
      .select()
      .from(helpEntries)
      .orderBy(asc(helpEntries.position), asc(helpEntries.createdAt));
  }

  private draft(row: Row): HelpEntryDraft {
    return {
      kind: row.kind as HelpKind,
      audiences: row.audiences as HelpAudience[],
      published: row.published,
      date: row.date,
      content: row.content,
      publishAt: row.publishAt?.toISOString() ?? null,
      notify: row.notify,
    };
  }

  private admin(row: Row): AdminHelpEntry {
    return {
      ...this.draft(row),
      id: row.id,
      state: this.stateOf(this.draft(row)),
      position: row.position,
      updatedAt: row.updatedAt.toISOString(),
      publishAt: row.publishAt?.toISOString() ?? null,
      notify: row.notify,
      notifiedAt: row.notifiedAt?.toISOString() ?? null,
    };
  }

  /** Trims the texts, drops empty languages and requires Spanish. */
  private clean(input: HelpEntryDto) {
    const content: HelpContent = {};
    for (const locale of LOCALES) {
      const title = input.content[locale]?.title?.trim().slice(0, HELP_TITLE_MAX);
      const body = input.content[locale]?.body?.trim().slice(0, HELP_BODY_MAX);
      if (title && body) content[locale] = { title, body };
    }
    if (!content.es) throw invalid('The Spanish title and text are required');
    const audiences = HELP_AUDIENCES.filter((a) => input.audiences.includes(a));
    if (!audiences.length) throw invalid('Choose who sees this entry');
    return {
      kind: input.kind,
      audiences,
      published: input.published,
      date: input.kind === 'news' ? (input.date ?? null) : null,
      publishAt: input.publishAt ? new Date(input.publishAt) : null,
      notify: input.kind === 'news' && input.notify === true,
      content,
    };
  }

  private record(action: string, id: string | null, auth: Authenticated, meta: RequestMeta) {
    return this.audit.record({
      action,
      actorUserId: auth.user.id,
      targetType: 'help_entry',
      targetId: id ?? undefined,
      ip: meta.ip,
    });
  }
}
