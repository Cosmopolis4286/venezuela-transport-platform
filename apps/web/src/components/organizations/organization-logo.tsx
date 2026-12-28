import Image from 'next/image';
import { Bike, Bus, CarFront, Palmtree, type LucideIcon } from 'lucide-react';
import type { OrganizationType } from '@vtp/shared-types';
import { cn } from '@/lib/utils';
import { publicEnv } from '@/lib/env';

const DEFAULT_MARK = {
  bus_company: {
    Icon: Bus,
    style: 'bg-blue-50 dark:bg-blue-500/15 text-blue-800 dark:text-blue-300',
  },
  taxi_line: {
    Icon: CarFront,
    style: 'bg-amber-50 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300',
  },
  moto_line: {
    Icon: Bike,
    style: 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-800 dark:text-emerald-300',
  },
  terminal: { Icon: Bus, style: 'bg-slate-100 text-slate-700' },
  tourism_operator: { Icon: Palmtree, style: 'bg-teal-50 text-teal-800' },
} satisfies Record<OrganizationType, { Icon: LucideIcon; style: string }>;

/**
 * Organization mark: custom image when uploaded, otherwise the built-in mark for its transport type.
 */
export function OrganizationLogo({
  name,
  type,
  logoUrl,
  className,
}: {
  name: string;
  type: OrganizationType;
  logoUrl?: string | null;
  className?: string;
}) {
  const { Icon, style } = DEFAULT_MARK[type];
  const apiOrigin = publicEnv.NEXT_PUBLIC_API_BASE_URL.replace(/\/api\/v1\/?$/, '');
  const imageSrc = logoUrl?.startsWith('http')
    ? logoUrl
    : logoUrl
      ? `${apiOrigin}${logoUrl}`
      : null;
  return (
    <span
      aria-label={`Logo de ${name}`}
      role="img"
      className={cn(
        'flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-lg',
        style,
        className,
      )}
    >
      {imageSrc ? (
        <Image
          src={imageSrc}
          alt=""
          width={64}
          height={64}
          unoptimized
          className="h-full w-full bg-white object-contain p-0.5"
        />
      ) : (
        <Icon aria-hidden className="h-5 w-5" />
      )}
    </span>
  );
}
