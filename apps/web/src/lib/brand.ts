import type { SiteBrand } from '@vtp/shared-types';

/** Address of the logo on this website (it hands over the API's file), with its version stamp. */
export function brandLogoSrc(brand: Pick<SiteBrand, 'logoPath'>): string | null {
  if (!brand.logoPath) return null;
  const stamp = /[?&]v=(\d+)/.exec(brand.logoPath)?.[1];
  return stamp ? `/marca/logo?v=${stamp}` : '/marca/logo';
}
