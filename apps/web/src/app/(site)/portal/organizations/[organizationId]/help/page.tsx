import type { Metadata } from 'next';
import { Suspense } from 'react';
import { HelpCenter } from '@/components/portal/help-center';
import { LoadingBlock } from '@/components/ui/loading-block';

export const metadata: Metadata = { title: 'Ayuda y soporte' };

export default function OrganizationHelpPage() {
  return (
    <Suspense fallback={<LoadingBlock />}>
      <HelpCenter audience="organization" />
    </Suspense>
  );
}
