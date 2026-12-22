import Image from 'next/image';
import type { OrganizationType } from '@vtp/shared-types';
import { cn } from '@/lib/utils';

export function organizationTypeForMode(mode: string): OrganizationType {
  if (mode === 'car') return 'taxi_line';
  if (mode === 'motorcycle') return 'moto_line';
  return 'bus_company';
}

const LOGOS: Partial<Record<OrganizationType, { src: string; label: string }>> = {
  bus_company: { src: '/logos/buses.svg', label: 'Línea de autobuses' },
  taxi_line: { src: '/logos/taxis.svg', label: 'Línea de taxis' },
  moto_line: { src: '/logos/mototaxis.svg', label: 'Línea de mototaxis' },
};

/** Consistent transport-line identity used in search, catalogs, details and travel documents. */
export function OrganizationLogo({
  type,
  name,
  size = 'md',
  className,
}: {
  type: OrganizationType;
  name?: string;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}) {
  const logo = LOGOS[type];
  if (!logo) return null;
  const dimension = size === 'sm' ? 36 : size === 'lg' ? 72 : 48;
  return (
    <span
      className={cn('relative inline-flex shrink-0 overflow-hidden rounded-xl', className)}
      style={{ width: dimension, height: dimension }}
      role="img"
      aria-label={name ? `Logo de ${name}` : logo.label}
      title={name ?? logo.label}
    >
      <Image
        src={logo.src}
        alt=""
        aria-hidden
        fill
        sizes={`${dimension}px`}
        className="object-cover"
      />
    </span>
  );
}
