import {
  LOCALES,
  SITE_MENU_PATHS,
  SITE_MODULES,
  SITE_MENU_LABEL_MAX,
  BRAND_NAME_MAX,
  BRAND_TAGLINE_MAX,
  SITE_FIELD_MAX,
  type SiteConfig,
} from '@vtp/shared-types';
import type { Metadata } from 'next';
import Link from 'next/link';
import { ActionForm, SubmitButton } from '@/components/portal/action-form';
import { Card, CardContent, CardTitle } from '@/components/ui/card';
import { Input, Textarea } from '@/components/ui/input';
import { MESSAGES } from '@/i18n/messages';
import { apiFetch } from '@/lib/server/api';
import { requirePlatformPermission } from '@/lib/server/session';
import { brandLogoSrc } from '@/lib/brand';
import { removeLogo, saveBrand, saveSite, uploadLogo } from './actions';

export const metadata: Metadata = { title: 'Página de inicio y menú' };

const LOCALE_NAMES = { es: 'Español', en: 'English', 'pt-BR': 'Português' } as const;

/**
 * The public website's header menu and landing sections (ADR-116): what shows, in which order and
 * with which words. An empty text keeps the built-in one.
 */
export default async function SiteAdminPage() {
  await requirePlatformPermission('site.manage');
  const site = await apiFetch<SiteConfig>('/admin/site');
  const logo = brandLogoSrc(site.brand);
  const intro =
    'Las garantías se muestran dentro de la portada, bajo el buscador; si apagas la portada, el buscador queda igual arriba. En los textos con lista, una línea por elemento y «Título | texto» donde haya dos partes.';
  const otherIntro =
    'Título, texto y pasos de las páginas de Taxi y Turismo. Vacío usa el texto de siempre. «Orden» solo importa entre secciones de la portada.';
  const sections = (group: 'landing' | 'other', title: string, description: string) => (
    <Card>
      <CardContent className="flex flex-col gap-4 p-6">
        <CardTitle>{title}</CardTitle>
        <p className="text-sm text-muted-foreground">{description}</p>
        {site.modules
          .filter(
            (module) => (SITE_MODULES[module.key].page === 'landing') === (group === 'landing'),
          )
          .map((module, index) => {
            const spec = SITE_MODULES[module.key];
            return (
              <details
                key={module.key}
                className="rounded-md border p-3"
                open={index === 0 && group === 'landing'}
              >
                <summary className="cursor-pointer text-sm font-medium">{spec.label}</summary>
                <div className="mt-3 flex flex-col gap-4">
                  <div className="flex flex-wrap items-center gap-4 text-sm">
                    <label className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        name={`modOn:${module.key}`}
                        defaultChecked={module.enabled}
                      />
                      Visible
                    </label>
                    <label className="flex items-center gap-2">
                      Orden
                      <Input
                        type="number"
                        min={1}
                        max={99}
                        name={`modOrder:${module.key}`}
                        defaultValue={index + 1}
                        className="w-20"
                      />
                    </label>
                  </div>
                  <div className="grid gap-4 lg:grid-cols-3">
                    {LOCALES.map((locale) => (
                      <div key={locale} className="flex flex-col gap-2">
                        <p className="text-xs font-semibold uppercase text-muted-foreground">
                          {LOCALE_NAMES[locale]}
                        </p>
                        {spec.fields.map((field) => {
                          const name = `mod:${module.key}:${locale}:${field.name}`;
                          const value = module.content[locale]?.[field.name] ?? '';
                          return (
                            <label key={name} className="flex flex-col gap-1 text-xs">
                              {field.label}
                              {field.kind === 'text' ? (
                                <Input name={name} defaultValue={value} maxLength={200} />
                              ) : (
                                <Textarea
                                  name={name}
                                  defaultValue={value}
                                  rows={field.kind === 'textarea' ? 3 : 5}
                                  maxLength={SITE_FIELD_MAX}
                                />
                              )}
                            </label>
                          );
                        })}
                      </div>
                    ))}
                  </div>
                </div>
              </details>
            );
          })}
      </CardContent>
    </Card>
  );
  return (
    <>
      <div className="flex flex-col gap-2">
        <Link href="/admin" className="text-sm text-muted-foreground hover:underline">
          ← Administración
        </Link>
        <h1 className="text-2xl font-bold tracking-tight">Página de inicio y menú</h1>
        <p className="text-sm text-muted-foreground">
          Elige qué entradas lleva el menú de arriba y qué secciones tiene la portada, en qué orden
          y con qué palabras (español, inglés y portugués). Un texto vacío usa el de siempre. Los
          cambios se ven en la web en unos minutos.
        </p>
      </div>
      <Card>
        <CardContent className="flex flex-col gap-6 p-6">
          <div className="flex flex-col gap-1">
            <CardTitle>Marca: nombre y logo</CardTitle>
            <p className="text-sm text-muted-foreground">
              El nombre y el logo salen en el menú, el pie, el acceso, los paneles y el título de la
              pestaña. Sin logo se usa la marca de siempre.
            </p>
          </div>
          <ActionForm action={saveBrand} className="grid gap-4 lg:grid-cols-3">
            <label className="flex flex-col gap-1 text-sm">
              Nombre
              <Input
                name="name"
                defaultValue={site.brand.name}
                maxLength={BRAND_NAME_MAX}
                required
              />
            </label>
            <label className="flex flex-col gap-1 text-sm lg:col-span-2">
              Lema (opcional)
              <Input
                name="tagline"
                defaultValue={site.brand.tagline}
                maxLength={BRAND_TAGLINE_MAX}
              />
            </label>
            <div className="lg:col-span-3">
              <SubmitButton
                confirm="El nombre y el lema cambian en el menú, el pie, el acceso, los paneles y el título de la pestaña, para todos."
                confirmTitle="¿Guardar el nombre de la marca?"
                confirmLabel="Sí, guardar"
              >
                Guardar nombre
              </SubmitButton>
            </div>
          </ActionForm>
          <div className="flex flex-col gap-3 border-t pt-4">
            <p className="text-sm font-medium">Logo</p>
            <div className="flex items-center gap-4">
              {logo ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={logo} alt="Logo actual" className="h-14 w-auto rounded-md border p-1" />
              ) : (
                <span className="text-sm text-muted-foreground">
                  Ninguno: se usa el de siempre.
                </span>
              )}
            </div>
            <ActionForm action={uploadLogo} className="flex flex-wrap items-end gap-3">
              <label className="flex flex-col gap-1 text-sm">
                Imagen JPG o PNG (hasta 1 MB, mejor con fondo transparente)
                <Input type="file" name="file" accept="image/png,image/jpeg" required />
              </label>
              <SubmitButton>Subir logo</SubmitButton>
            </ActionForm>
            {logo ? (
              <ActionForm action={removeLogo}>
                <SubmitButton
                  confirm="Se quita el logo actual de la plataforma."
                  confirmTitle="¿Quitar el logo?"
                  confirmLabel="Sí, quitar"
                  variant="outline"
                >
                  Quitar logo
                </SubmitButton>
              </ActionForm>
            ) : null}
          </div>
        </CardContent>
      </Card>
      <ActionForm action={saveSite}>
        <div className="flex flex-col gap-6">
          <Card>
            <CardContent className="flex flex-col gap-4 p-6">
              <CardTitle>Menú de la web</CardTitle>
              <p className="text-sm text-muted-foreground">
                «Orden» va de menor a mayor. Apaga una entrada para esconderla; deja al menos una.
              </p>
              {site.menu.map((item, index) => (
                <div key={item.key} className="grid gap-2 rounded-md border p-3 lg:grid-cols-6">
                  <div className="flex flex-col gap-1 lg:col-span-2">
                    <span className="text-sm font-medium">
                      {(MESSAGES.es.nav as Record<string, string>)[item.key]}{' '}
                      <span className="text-xs text-muted-foreground">
                        /{SITE_MENU_PATHS[item.key] || ''}
                      </span>
                    </span>
                    <label className="flex items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        name={`menuOn:${item.key}`}
                        defaultChecked={item.enabled}
                      />
                      Visible
                    </label>
                    <label className="flex items-center gap-2 text-sm">
                      Orden
                      <Input
                        type="number"
                        min={1}
                        max={99}
                        name={`menuOrder:${item.key}`}
                        defaultValue={index + 1}
                        className="w-20"
                      />
                    </label>
                  </div>
                  {LOCALES.map((locale) => (
                    <label key={locale} className="flex flex-col gap-1 text-xs">
                      {LOCALE_NAMES[locale]}
                      <Input
                        name={`menuLabel:${item.key}:${locale}`}
                        defaultValue={item.labels[locale] ?? ''}
                        maxLength={SITE_MENU_LABEL_MAX}
                        placeholder={(MESSAGES[locale].nav as Record<string, string>)[item.key]}
                      />
                    </label>
                  ))}
                </div>
              ))}
            </CardContent>
          </Card>
          {sections('landing', 'Secciones de la portada', intro)}
          {sections('other', 'Textos de otras páginas', otherIntro)}
          <SubmitButton
            confirm="El menú y los textos de la portada cambian en la web pública en unos minutos, para todos. Un texto vacío usa el de siempre."
            confirmTitle="¿Publicar los cambios del sitio?"
            confirmLabel="Sí, guardar"
          >
            Guardar
          </SubmitButton>
        </div>
      </ActionForm>
    </>
  );
}
