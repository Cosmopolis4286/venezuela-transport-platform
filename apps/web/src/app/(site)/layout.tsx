import type { Metadata } from 'next';
import { Toaster } from '@/components/ui/toaster';
import { Suspense } from 'react';
import { BrandedFooter } from '@/components/layout/branded-footer';
import { MESSAGES } from '@/i18n/messages';
import { getBrand } from '@/lib/server/site';
import '../globals.css';

export async function generateMetadata(): Promise<Metadata> {
  const brand = await getBrand();
  return {
    title: {
      default: brand.tagline ? `${brand.name} · ${brand.tagline}` : brand.name,
      template: `%s · ${brand.name}`,
    },
    description: 'Busca y reserva viajes en autobús en Venezuela.',
  };
}

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html lang="es-VE" className="h-full">
      <body className="flex min-h-full flex-col font-sans">
        <div className="flex flex-1 flex-col">{children}</div>
        <Suspense fallback={null}>
          <BrandedFooter locale="es" segment="es" t={MESSAGES.es} />
        </Suspense>
        <Toaster />
      </body>
    </html>
  );
}
