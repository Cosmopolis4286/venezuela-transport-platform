import { Clock, ShieldCheck, Tag } from 'lucide-react';
import { Suspense } from 'react';
import { BrandLogo } from '@/components/layout/brand-logo';
import { getBrand } from '@/lib/server/site';

const TRUST = [
  { icon: ShieldCheck, label: 'Reservas seguras' },
  { icon: Clock, label: 'Horarios confirmados' },
  { icon: Tag, label: 'Precios claros' },
];

async function AuthShell({ children }: { children: React.ReactNode }) {
  const brand = await getBrand();
  return (
    <div className="grid flex-1 lg:grid-cols-2">
      <aside className="relative hidden flex-col justify-between overflow-hidden bg-navy p-10 lg:flex">
        <div className="absolute inset-0 bg-gradient-to-b from-navy-600 via-navy to-navy-800" />
        <div className="relative">
          <BrandLogo href="/es" light brand={brand} />
        </div>
        <div className="relative space-y-6 text-white">
          <h2 className="text-2xl font-bold tracking-tight">Viaja por Venezuela con confianza</h2>
          <p className="max-w-sm text-white/70">
            Compara precios, horarios y empresas. Reserva tu puesto en minutos y lleva tu boleto en
            el teléfono.
          </p>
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
