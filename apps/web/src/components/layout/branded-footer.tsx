import type * as React from 'react';
import { PublicFooter } from '@/components/layout/public-footer';
import { getBrand } from '@/lib/server/site';

/** The public footer with the platform's name and logo from the administration (ADR-120). */
export async function BrandedFooter(
  props: Omit<React.ComponentProps<typeof PublicFooter>, 'brand'>,
) {
  return <PublicFooter {...props} brand={await getBrand()} />;
}
