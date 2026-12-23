import { Skeleton } from '@/components/ui/skeleton';

/**
 * What a page shows while its data loads: the outline of a title and a few lines instead of the
 * word «Cargando…». Screen readers still hear it.
 */
export function LoadingBlock() {
  return (
    <div role="status" aria-live="polite" className="flex flex-col gap-3">
      <span className="sr-only">Cargando…</span>
      <Skeleton className="h-6 w-1/3" />
      <Skeleton className="h-4 w-full" />
      <Skeleton className="h-4 w-5/6" />
      <Skeleton className="h-24 w-full" />
    </div>
  );
}
