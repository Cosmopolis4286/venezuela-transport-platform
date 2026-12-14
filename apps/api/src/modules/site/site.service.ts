import { HttpStatus, Injectable } from '@nestjs/common';
import {
  LOCALES,
  SITE_FIELD_MAX,
  SITE_MENU_KEYS,
  SITE_MENU_LABEL_MAX,
  SITE_MODULES,
  SITE_MODULE_KEYS,
  type SiteConfig,
  type SiteContent,
  type SiteMenuItem,
  type SiteModule,
  type UpdateSiteConfigRequest,
} from '@vtp/shared-types';
import { AuditService } from '../audit/audit.service.js';
import { ApiException } from '../../common/errors/api.exception.js';
import { DatabaseService } from '../../database/database.service.js';
import { recordChanges } from '../history/history.js';
import type { Authenticated, RequestMeta } from '../identity/sessions.service.js';
import { BrandService } from './brand.service.js';
import { siteBrand, siteMenuItems, siteModules } from './site.schema.js';

const clean = (value: unknown, max: number): string =>
  typeof value === 'string' ? value.replace(/\r\n/g, '\n').trim().slice(0, max) : '';

/** Landing sections and header menu that the platform admin edits (ADR-116). */
@Injectable()
export class SiteService {
  constructor(
    private readonly database: DatabaseService,
    private readonly audit: AuditService,
    private readonly brand: BrandService,
  ) {}

  /** The stored order and texts, completed with every entry that was never saved (all on). */
  async config(): Promise<SiteConfig> {
    const db = this.database.db;
    const [menuRows, moduleRows, brand, brandRows] = await Promise.all([
      db.select().from(siteMenuItems),
      db.select().from(siteModules),
      this.brand.get(),
      db.select({ updatedAt: siteBrand.updatedAt }).from(siteBrand),
    ]);
    const order = <T extends { key: string; position: number }>(
      rows: T[],
      keys: readonly string[],
    ) => {
      const byKey = new Map(rows.map((row) => [row.key, row]));
      return [...keys]
        .map((key, index) => ({ key, row: byKey.get(key), index }))
        .sort((a, b) => (a.row?.position ?? 100 + a.index) - (b.row?.position ?? 100 + b.index));
    };
    const menu = order(menuRows, SITE_MENU_KEYS).map(({ key, row }): SiteMenuItem => ({
      key: key as SiteMenuItem['key'],
      enabled: row?.enabled ?? true,
      labels: row?.labels ?? {},
    }));
    const modules = order(moduleRows, SITE_MODULE_KEYS).map(({ key, row }): SiteModule => ({
      key: key as SiteModule['key'],
      enabled: row?.enabled ?? true,
      content: row?.content ?? {},
    }));
    const updated = [...menuRows, ...moduleRows, ...brandRows].map((row) =>
      row.updatedAt.getTime(),
    );
    return {
      menu,
      modules,
      brand,
      updatedAt: updated.length ? new Date(Math.max(...updated)).toISOString() : null,
    };
  }

  async update(
    input: UpdateSiteConfigRequest,
    auth: Authenticated,
    meta: RequestMeta,
  ): Promise<SiteConfig> {
    const menuKeys = input.menu.map((item) => item.key);
    const moduleKeys = input.modules.map((item) => item.key);
    if (
      new Set(menuKeys).size !== menuKeys.length ||
      new Set(moduleKeys).size !== moduleKeys.length
    ) {
      throw new ApiException(
        'VALIDATION_FAILED',
        'Cada entrada va una sola vez.',
        HttpStatus.BAD_REQUEST,
      );
    }
    const menu = input.menu.map((item, position) => {
      const labels: Record<string, string> = {};
      for (const locale of LOCALES) {
        const label = clean(item.labels?.[locale], SITE_MENU_LABEL_MAX);
        if (label) labels[locale] = label;
      }
      return { key: item.key, position, enabled: item.enabled, labels };
    });
    const modules = input.modules.map((item, position) => {
      const fields = new Set<string>(SITE_MODULES[item.key].fields.map((field) => field.name));
      const content: SiteContent = {};
      for (const locale of LOCALES) {
        const texts: Record<string, string> = {};
        for (const [name, value] of Object.entries(item.content?.[locale] ?? {})) {
          const text = fields.has(name) ? clean(value, SITE_FIELD_MAX) : '';
          if (text) texts[name] = text;
        }
        if (Object.keys(texts).length > 0) content[locale] = texts;
      }
      return { key: item.key, position, enabled: item.enabled, content };
    });
    // The landing always keeps its search; an empty menu would leave visitors without a way in.
    if (!menu.some((item) => item.enabled)) {
      throw new ApiException(
        'VALIDATION_FAILED',
        'Deja al menos una entrada activa en el menú.',
        HttpStatus.BAD_REQUEST,
      );
    }
    const before = await this.config();
    await this.database.db.transaction(async (tx) => {
      for (const row of menu) {
        await tx
          .insert(siteMenuItems)
          .values(row)
          .onConflictDoUpdate({
            target: siteMenuItems.key,
            set: { ...row, updatedAt: new Date() },
          });
      }
      for (const row of modules) {
        await tx
          .insert(siteModules)
          .values(row)
          .onConflictDoUpdate({ target: siteModules.key, set: { ...row, updatedAt: new Date() } });
      }
      const changes = [
        ...menu.map((row) => {
          const old = before.menu.find((item) => item.key === row.key);
          return {
            key: `menu.${row.key}`,
            from: {
              enabled: old?.enabled,
              labels: old?.labels,
              position: before.menu.indexOf(old!),
            },
            to: { enabled: row.enabled, labels: row.labels, position: row.position },
          };
        }),
        ...modules.map((row) => {
          const old = before.modules.find((item) => item.key === row.key);
          return {
            key: `module.${row.key}`,
            from: {
              enabled: old?.enabled,
              content: old?.content,
              position: before.modules.indexOf(old!),
            },
            to: { enabled: row.enabled, content: row.content, position: row.position },
          };
        }),
      ];
      await recordChanges(tx, { entity: 'site_content', userId: auth.user.id, changes });
    });
    await this.audit.record({
      action: 'site.updated',
      actorUserId: auth.user.id,
      targetType: 'site',
      ip: meta.ip,
    });
    return this.config();
  }
}
