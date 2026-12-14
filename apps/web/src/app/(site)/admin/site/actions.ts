'use server';

import {
  LOCALES,
  SITE_MENU_KEYS,
  SITE_MODULE_KEYS,
  SITE_MODULES,
  type SiteContent,
  type UpdateSiteConfigRequest,
} from '@vtp/shared-types';
import { refresh } from 'next/cache';
import type { FormState } from '@/lib/form-state';
import { apiRequest } from '@/lib/server/api';
import { failure } from '@/lib/server/form-actions';

const MESSAGES = {
  VALIDATION_FAILED: 'Revisa el formulario: deja al menos una entrada activa en el menú.',
};

const order = (form: FormData, name: string, fallback: number) => {
  const value = Number(form.get(name));
  return Number.isFinite(value) && value > 0 ? value : fallback;
};

/** Saves the header menu and the landing sections: order, visibility and texts per language (ADR-115). */
export async function saveSite(_: FormState, form: FormData): Promise<FormState> {
  const menu = SITE_MENU_KEYS.map((key, index) => ({
    key,
    position: order(form, `menuOrder:${key}`, 100 + index),
    enabled: form.get(`menuOn:${key}`) === 'on',
    labels: Object.fromEntries(
      LOCALES.map((locale) => [
        locale,
        String(form.get(`menuLabel:${key}:${locale}`) ?? '').trim(),
      ]),
    ),
  }))
    .sort((a, b) => a.position - b.position)
    .map(({ key, enabled, labels }) => ({ key, enabled, labels }));
  const modules = SITE_MODULE_KEYS.map((key, index) => {
    const content: SiteContent = {};
    for (const locale of LOCALES) {
      content[locale] = Object.fromEntries(
        SITE_MODULES[key].fields.map((field) => [
          field.name,
          String(form.get(`mod:${key}:${locale}:${field.name}`) ?? '').trim(),
        ]),
      );
    }
    return {
      key,
      position: order(form, `modOrder:${key}`, 100 + index),
      enabled: form.get(`modOn:${key}`) === 'on',
      content,
    };
  })
    .sort((a, b) => a.position - b.position)
    .map(({ key, enabled, content }) => ({ key, enabled, content }));
  const body: UpdateSiteConfigRequest = { menu, modules };
  try {
    await apiRequest('/admin/site', { method: 'PUT', body });
  } catch (error) {
    return failure(error, MESSAGES);
  }
  refresh();
  return { success: 'Guardado. La página pública se actualiza en unos minutos.' };
}
