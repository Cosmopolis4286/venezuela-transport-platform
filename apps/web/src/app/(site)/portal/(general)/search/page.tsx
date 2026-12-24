import type { Metadata } from 'next';
import { Suspense } from 'react';
import { PageTitle } from '@/components/layout/page-header';
import { SearchResults } from '@/components/search/search-results';
import { LoadingBlock } from '@/components/ui/loading-block';

export const metadata: Metadata = { title: 'Buscar viajes' };

/**
 * Trip search inside the portal (ADR-242): the same form and results as the public site
 * (`SearchResults`), in Spanish and without leaving the menu. Choosing a departure continues to
 * the booking page, already signed in.
 */
export default function PortalSearchPage({ searchParams }: PageProps<'/portal/search'>) {
  return (
    <>
      <PageTitle>Buscar viajes</PageTitle>
      <Suspense fallback={<LoadingBlock />}>
        <SearchResults searchParams={searchParams} locale="es" base="/portal/search" embedded />
      </Suspense>
    </>
  );
}
