import { DEFAULT_BRAND, type SiteBrand } from '@vtp/shared-types';
import { Bus } from 'lucide-react';
import Link from 'next/link';
import { brandLogoSrc } from '@/lib/brand';
import { cn } from '@/lib/utils';

/**
 * The platform's mark and name. Both come from the administration (ADR-120): the uploaded logo
 * replaces the built-in bus tile, and the name is whatever the administrator wrote.
 */
export function BrandLogo({
  href,
  className,
  light = false,
  showText = true,
  brand = DEFAULT_BRAND,
}: {
  href: string;
  className?: string;
  /** For navy backgrounds. */
  light?: boolean;
  showText?: boolean;
  brand?: Pick<SiteBrand, 'name' | 'logoPath'>;
}) {
  const logo = brandLogoSrc(brand);
  return (
    <Link
      href={href}
      className={cn('flex items-center gap-2 font-semibold', className)}
      aria-label={brand.name}
    >
      {logo ? (
        // A plain <img>: the file is already small and comes from our own address, with a version stamp.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={logo}
          alt=""
          className={cn(
            'h-9 w-auto max-w-[8rem] rounded-lg object-contain',
            light && 'bg-white p-0.5',
          )}
        />
      ) : (
        <span
          className={cn(
            'relative flex h-9 w-9 items-center justify-center rounded-lg',
            light ? 'bg-white/10 text-white' : 'bg-navy text-white',
          )}
        >
          <Bus className="h-5 w-5" />
          <span
            className="absolute -top-0.5 -right-0.5 h-2.5 w-2.5 rounded-full bg-orange"
            aria-hidden="true"
          />
        </span>
      )}
      {showText ? (
        <span
          className={cn('text-lg font-bold tracking-tight', light ? 'text-white' : 'text-navy')}
        >
          {brand.name}
        </span>
      ) : null}
    </Link>
  );
}
