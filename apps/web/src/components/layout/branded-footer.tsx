import type { Locale } from '@vtp/shared-types';
import type * as React from 'react';
import { PublicFooter } from '@/components/layout/public-footer';
import { getSite } from '@/lib/server/site';

/** The public footer with the name, logo and contact texts from the administration (ADR-120, ADR-123). */
export async function BrandedFooter(
  props: Omit<React.ComponentProps<typeof PublicFooter>, 'brand' | 'contact'> & { locale: Locale },
) {
  const site = await getSite();
  const footer = site.modules.find((module) => module.key === 'footer');
  const { locale, ...rest } = props;
  return <PublicFooter {...rest} brand={site.brand} contact={footer?.content[locale]} />;
}
