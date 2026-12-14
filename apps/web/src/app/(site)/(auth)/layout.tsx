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

const DEFAULT_IMAGE =
  'https://images.pexels.com/photos/14003463/pexels-photo-14003463.jpeg?auto=compress&cs=tinysrgb&h=900&w=600';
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
    image: /^https:\/\/[^\s"'()<>]+$/.test(image) ? image : DEFAULT_IMAGE,
  };
}

async function AccessImage() {
  const { image } = await accessContent();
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
              {TRUST.map(({ icon: Icon, label }) => (
                <li key={label} className="flex items-center gap-2 text-sm text-white/80">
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
          <div className="flex items-center justify-between p-4 lg:hidden">
            <BrandLogo href="/es" brand={brand} />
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
