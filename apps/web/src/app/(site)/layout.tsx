import type { Metadata } from 'next';
import { Suspense } from 'react';
import { ConnectionBanner } from '@/components/site/connection-banner';
import { ServiceWorker } from '@/components/site/service-worker';
import { Toaster } from '@/components/ui/toaster';
import { getBrandForMetadata } from '@/lib/server/site';
import { THEME_SCRIPT } from '@/lib/theme';
import '../globals.css';

export async function generateMetadata(): Promise<Metadata> {
  const brand = await getBrandForMetadata();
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
    <html lang="es-VE" className="h-full" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body className="flex min-h-full flex-col font-sans">
        <Suspense fallback={null}>
          <ConnectionBanner />
        </Suspense>
        <ServiceWorker />
        <div className="flex flex-1 flex-col">{children}</div>
        <Toaster />
      </body>
    </html>
  );
}
