import type { Metadata } from 'next';
import { Suspense } from 'react';
import { HelpCenter } from '@/components/portal/help-center';
import { LoadingBlock } from '@/components/ui/loading-block';
import { portalKind } from '@/lib/server/portal-access';

export const metadata: Metadata = { title: 'Ayuda y soporte' };

export default function HelpPage() {
  return (
    <Suspense fallback={<LoadingBlock />}>
      <Help />
    </Suspense>
  );
}

/** Each kind of person reads the help written for them (passengers do not see the operators' FAQ). */
async function Help() {
  const kind = await portalKind();
  return (
    <HelpCenter
      audience={kind === 'driver' ? 'driver' : kind === 'passenger' ? 'passenger' : 'organization'}
    />
  );
}
