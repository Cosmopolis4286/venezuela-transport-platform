import type { Metadata } from 'next';
import { Suspense } from 'react';
import { PageTitle } from '@/components/layout/page-header';
import { PlanResults } from '@/components/search/plan-results';
import { LoadingBlock } from '@/components/ui/loading-block';

export const metadata: Metadata = { title: 'Planificar viaje' };

/** Trip planning inside the signed-in portal; subsequent confirmed legs book in the portal too. */
export default function PortalPlanPage({ searchParams }: PageProps<'/portal/search/plan'>) {
  return (
    <>
      <PageTitle>Planificar viaje</PageTitle>
      <Suspense fallback={<LoadingBlock />}>
        <PlanResults searchParams={searchParams} locale="es" portal />
      </Suspense>
    </>
  );
}
