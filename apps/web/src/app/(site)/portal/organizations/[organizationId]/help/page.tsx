import type { Metadata } from 'next';
import { Suspense } from 'react';
import { HelpCenter } from '@/components/portal/help-center';
import { LoadingBlock } from '@/components/ui/loading-block';

export const metadata: Metadata = { title: 'Ayuda y soporte' };

export default function OrganizationHelpPage({
  params,
}: PageProps<'/portal/organizations/[organizationId]/help'>) {
  return (
    <Suspense fallback={<LoadingBlock />}>
      <Help params={params} />
    </Suspense>
  );
}

async function Help({ params }: { params: Promise<{ organizationId: string }> }) {
  const { organizationId } = await params;
  return <HelpCenter audience="organization" organizationId={organizationId} />;
}
