'use server';

import {
  LOCALES,
  SITE_MENU_KEYS,
  SITE_MODULE_KEYS,
  SITE_MODULES,
  type SiteContent,
  type UpdateSiteBrandRequest,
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

/** Saves the header menu and the landing sections: order, visibility and texts per language (ADR-116). */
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

const BRAND_MESSAGES = {
  VALIDATION_FAILED: 'Revisa el nombre (hasta 40 letras) y que el logo sea un JPG o PNG.',
  PAYLOAD_TOO_LARGE: 'El logo es demasiado grande. Usa una imagen de menos de 1 MB.',
};

/** Saves the platform's name and tagline (ADR-120). */
export async function saveBrand(_: FormState, form: FormData): Promise<FormState> {
  const body: UpdateSiteBrandRequest = {
    name: String(form.get('name') ?? '').trim(),
    tagline: String(form.get('tagline') ?? '').trim(),
  };
  if (!body.name) return { error: 'Escribe el nombre de la marca.' };
  try {
    await apiRequest('/admin/site/brand', { method: 'PUT', body });
  } catch (error) {
    return failure(error, BRAND_MESSAGES);
  }
  refresh();
  return { success: 'Guardado. El nombre se actualiza en la web en unos minutos.' };
}

const LOGO_MAX_BYTES = 1_000_000;

/** Uploads the logo (JPG or PNG; the API checks the real format). */
export async function uploadLogo(_: FormState, form: FormData): Promise<FormState> {
  const file = form.get('file');
  if (!(file instanceof File) || file.size === 0)
    return { error: 'Elige una imagen para el logo.' };
  if (file.size > LOGO_MAX_BYTES) return { error: BRAND_MESSAGES.PAYLOAD_TOO_LARGE };
  const body = new FormData();
  body.set('file', file, file.name);
  try {
    await apiRequest('/admin/site/brand/logo', { method: 'PUT', body });
  } catch (error) {
    return failure(error, BRAND_MESSAGES);
  }
  refresh();
  return { success: 'Logo guardado. Se ve en la web en unos minutos.' };
}

/** Goes back to the built-in mark. */
export async function removeLogo(): Promise<FormState> {
  try {
    await apiRequest('/admin/site/brand/logo', { method: 'DELETE' });
  } catch (error) {
    return failure(error, BRAND_MESSAGES);
  }
  refresh();
  return { success: 'Logo quitado. Se usa la marca de siempre.' };
}
