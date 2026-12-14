import { Bus } from 'lucide-react';
import Link from 'next/link';
import { cn } from '@/lib/utils';

/** VenRuta brand mark: a navy tile with a bus, and the name. */
export function BrandLogo({
  href,
  className,
  light = false,
  showText = true,
}: {
  href: string;
  className?: string;
  /** For navy backgrounds. */
  light?: boolean;
  showText?: boolean;
}) {
  return (
    <Link
      href={href}
      className={cn('flex items-center gap-2 font-semibold', className)}
      aria-label="VTP"
    >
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
      {showText ? (
        <span
          className={cn('text-lg font-bold tracking-tight', light ? 'text-white' : 'text-navy')}
        >
          VTP
        </span>
      ) : null}
    </Link>
  );
}
