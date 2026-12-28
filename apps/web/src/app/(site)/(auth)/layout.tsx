import { Clock, ShieldCheck, Tag } from 'lucide-react';
import { Suspense } from 'react';
import { BrandLogo } from '@/components/layout/brand-logo';
import { getBrand, getSite } from '@/lib/server/site';
import { AuthFooter } from './auth-footer';
import { RouteArt } from './route-art';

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
      <h2 className="bg-gradient-to-br from-white via-white to-teal-200 bg-clip-text text-3xl leading-tight font-bold tracking-tight text-transparent xl:text-4xl">
        {title}
      </h2>
      <p className="max-w-md text-base leading-relaxed text-white/70">{intro}</p>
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
          {/* A fine dot grid that fades out toward the bottom. */}
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0 opacity-40 [background-image:radial-gradient(rgba(255,255,255,0.18)_1px,transparent_1px)] [background-size:22px_22px] [mask-image:linear-gradient(to_bottom,black,transparent_85%)]"
          />
          <div className="relative">
            <BrandLogo href="/es" light brand={brand} />
          </div>
          <div className="relative motion-safe:animate-float">
            <RouteArt />
          </div>
          <div className="relative space-y-6 text-white">
            <Suspense fallback={<AccessText />}>
              <AccessTextFromSite />
            </Suspense>
            <ul className="grid gap-3 xl:grid-cols-3">
              {TRUST.map(({ icon: Icon, label }, index) => (
                <li
                  key={label}
                  style={{
                    animationDelay: `${150 + index * 120}ms`,
                    animationFillMode: 'backwards',
                  }}
                  className="flex items-center gap-2.5 rounded-xl border border-white/10 bg-white/5 px-3 py-2.5 text-sm text-white/85 backdrop-blur-sm transition-colors hover:border-teal-300/40 hover:bg-white/10 motion-safe:animate-slide-up"
                >
                  <Icon className="h-5 w-5 shrink-0 text-teal-300" />
                  {label}
                </li>
              ))}
            </ul>
          </div>
        </aside>
        <div className="flex flex-col">
          <div className="flex items-center justify-between bg-gradient-to-br from-navy to-navy/85 p-4 lg:hidden">
            <BrandLogo href="/es" light brand={brand} />
            <span className="text-xs text-white/60">{brand.tagline ?? ''}</span>
          </div>
          <main className="relative flex flex-1 items-center justify-center overflow-hidden bg-gradient-to-br from-slate-50 via-white to-teal-50/70 p-6 dark:from-navy-800 dark:via-navy-700 dark:to-navy-800 lg:p-10">
            {/* Soft colour and a faint grid behind the form, so the card floats. */}
            <div aria-hidden className="pointer-events-none absolute inset-0">
              <div className="absolute -top-24 -right-24 h-80 w-80 rounded-full bg-teal-300/25 blur-3xl dark:bg-teal-500/15 motion-safe:animate-aurora" />
              <div className="absolute -bottom-32 -left-20 h-96 w-96 rounded-full bg-primary/15 blur-3xl dark:bg-primary/20 motion-safe:animate-aurora [animation-delay:-7s] [animation-direction:alternate-reverse]" />
              <div className="absolute inset-0 opacity-60 [background-image:radial-gradient(rgba(15,23,42,0.08)_1px,transparent_1px)] dark:[background-image:radial-gradient(rgba(255,255,255,0.08)_1px,transparent_1px)] [background-size:24px_24px] [mask-image:radial-gradient(ellipse_at_center,black,transparent_75%)]" />
            </div>
            <div className="relative w-full max-w-sm [&>*]:border-white/70 [&>*]:bg-white/85 [&>*]:shadow-xl [&>*]:shadow-slate-900/10 [&>*]:backdrop-blur-md dark:[&>*]:border-white/10 dark:[&>*]:bg-navy-600/80 dark:[&>*]:shadow-black/40">
              {children}
            </div>
          </main>
        </div>
      </div>
      <AuthFooter brand={brand} />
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
