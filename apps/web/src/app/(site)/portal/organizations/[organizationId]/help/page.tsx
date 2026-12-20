import type { Metadata } from 'next';
import { Suspense } from 'react';
import { HelpCenter } from '@/components/portal/help-center';

export const metadata: Metadata = { title: 'Ayuda y soporte' };

export default function OrganizationHelpPage() {
  return (
    <Suspense fallback={<p className="text-muted-foreground">Cargando…</p>}>
      <HelpCenter audience="organization" />
    </Suspense>
  );
}
