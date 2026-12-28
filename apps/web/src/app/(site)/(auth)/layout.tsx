import { Clock, ShieldCheck, Tag } from 'lucide-react';
import { Suspense } from 'react';
import { BrandLogo } from '@/components/layout/brand-logo';
import { PanelFooter } from '@/components/layout/panel-footer';
import { getBrand, getSite } from '@/lib/server/site';

const TRUST = [
  { icon: ShieldCheck, label: 'Reservas seguras' },
  { icon: Clock, label: 'Horarios confirmados' },
  { icon: Tag, label: 'Precios claros' },
];

const DEFAULT_TITLE = 'Viaja por Venezuela con confianza';
const DEFAULT_INTRO =
  'Compara precios, horarios y empresas. Reserva tu puesto en minutos y lleva tu boleto en el teléfono.';

/** The admin's texts and photo for this panel (ADR-120); the sign-in pages are in Spanish. */
async function accessContent() {
  const site = await getSite();
  const content = site.modules.find((module) => module.key === 'access')?.content.es ?? {};
  const image = content.image?.trim() ?? '';
  return {
    title: content.title?.trim() || DEFAULT_TITLE,
    intro: content.intro?.trim() || DEFAULT_INTRO,
    // No photo unless the admin set one: the panel then shows its own animated gradient.
    image: /^https:\/\/[^\s"'()<>]+$/.test(image) ? image : null,
  };
}

async function AccessImage() {
  const { image } = await accessContent();
  if (!image) return null;
  return (
    <div
      className="absolute inset-0 bg-cover bg-center opacity-25"
      style={{ backgroundImage: `url(${image})` }}
    />
  );
}

function AccessText({
  title = DEFAULT_TITLE,
  intro = DEFAULT_INTRO,
}: {
  title?: string;
  intro?: string;
}) {
  return (
    <>
      <h2 className="text-2xl font-bold tracking-tight">{title}</h2>
      <p className="max-w-sm text-white/70">{intro}</p>
    </>
  );
}

async function AccessTextFromSite() {
  const { title, intro } = await accessContent();
  return <AccessText title={title} intro={intro} />;
}

/** Sign-in, registration and password recovery: VenRuta's split screen (navy panel + form). */
async function AuthShell({ children }: { children: React.ReactNode }) {
  const brand = await getBrand();
  return (
    <>
      <div className="grid flex-1 lg:grid-cols-2">
        <aside className="relative hidden flex-col justify-between overflow-hidden bg-navy p-10 lg:flex">
          {/* Two slow, blurred glows: depth without a photo to download. Still when motion is off. */}
          <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
            <div className="absolute -top-1/4 -left-1/4 h-3/4 w-3/4 rounded-full bg-teal-500/30 blur-3xl motion-safe:animate-aurora" />
            <div className="absolute -right-1/4 -bottom-1/4 h-2/3 w-2/3 rounded-full bg-primary/25 blur-3xl motion-safe:animate-aurora [animation-delay:-9s] [animation-direction:alternate-reverse]" />
          </div>
          <Suspense fallback={null}>
            <AccessImage />
          </Suspense>
          <div className="absolute inset-0 bg-gradient-to-b from-navy/70 via-navy/80 to-navy" />
          <div className="relative">
            <BrandLogo href="/es" light brand={brand} />
          </div>
          <div className="relative space-y-6 text-white">
            <Suspense fallback={<AccessText />}>
              <AccessTextFromSite />
            </Suspense>
            <ul className="flex flex-col gap-3">
              {TRUST.map(({ icon: Icon, label }, index) => (
                <li
                  key={label}
                  style={{
                    animationDelay: `${150 + index * 120}ms`,
                    animationFillMode: 'backwards',
                  }}
                  className="flex items-center gap-2 text-sm text-white/80 motion-safe:animate-slide-up"
                >
                  <Icon className="h-5 w-5 text-teal-300" />
                  {label}
                </li>
              ))}
            </ul>
          </div>
          <p className="relative text-xs text-white/50">
            {brand.tagline ? `${brand.name} · ${brand.tagline}` : brand.name}
          </p>
        </aside>
        <div className="flex flex-col">
          <div className="flex items-center justify-between bg-gradient-to-br from-navy to-navy/85 p-4 lg:hidden">
            <BrandLogo href="/es" light brand={brand} />
            <span className="text-xs text-white/60">{brand.tagline ?? ''}</span>
          </div>
          <main className="flex flex-1 items-center justify-center p-6 lg:p-10">
            <div className="w-full max-w-sm">{children}</div>
          </main>
        </div>
      </div>
      <PanelFooter brand={brand} />
    </>
  );
}

/** Sign-in, registration and password recovery: VenRuta's split screen (navy panel + form). */
export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<div className="flex-1" />}>
      <AuthShell>{children}</AuthShell>
    </Suspense>
  );
}
