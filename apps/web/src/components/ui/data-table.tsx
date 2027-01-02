import Link from 'next/link';
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

export interface Column<T> {
  /** Stable id of the column. */
  key: string;
  header: ReactNode;
  cell: (row: T) => ReactNode;
  /** `right` for amounts and counts. */
  align?: 'left' | 'right';
  /** The column is hidden below this breakpoint (its data should also be in the main cell). */
  hideBelow?: 'sm' | 'md' | 'lg';
  /** The row's main column: bold, and it never wraps its first line. */
  primary?: boolean;
  className?: string;
}

const HIDE = {
  sm: 'hidden sm:table-cell',
  md: 'hidden md:table-cell',
  lg: 'hidden lg:table-cell',
} as const;

/**
 * The portal's table: tinted header, row hover, an empty state and a caption for screen readers.
 * A Server Component: `cell` functions run on the server, so they may render links and badges but
 * must not be handed to a Client Component.
 */
export function DataTable<T>({
  columns,
  rows,
  rowKey,
  caption,
  empty = 'No hay nada que mostrar.',
}: {
  columns: Column<T>[];
  rows: T[];
  rowKey: (row: T) => string;
  caption: string;
  empty?: ReactNode;
}) {
  if (rows.length === 0) {
    return (
      <div className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">
        {empty}
      </div>
    );
  }
  return (
    <div
      className="overflow-x-auto rounded-lg border focus-visible:outline-2 focus-visible:outline-ring"
      // A wide table scrolls sideways: keyboard users need to focus it to move along it.
      tabIndex={0}
      role="region"
      aria-label={caption}
    >
      <table className="data-table w-full text-left text-sm">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr>
            {columns.map((column) => (
              <th
                key={column.key}
                scope="col"
                className={cn(
                  'px-3 py-2.5 text-xs uppercase tracking-wide',
                  column.align === 'right' && 'text-right',
                  column.hideBelow && HIDE[column.hideBelow],
                )}
              >
                {column.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={rowKey(row)}>
              {columns.map((column) => (
                <td
                  key={column.key}
                  className={cn(
                    'px-3 py-2.5 align-top',
                    column.align === 'right' && 'text-right tabular-nums',
                    column.primary && 'font-medium',
                    column.hideBelow && HIDE[column.hideBelow],
                    column.className,
                  )}
                >
                  {column.cell(row)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** «Mostrando 26–50 de 140» with Anterior / Siguiente links; `href(page)` builds each link. */
export function Pagination({
  page,
  pageSize,
  total,
  href,
}: {
  page: number;
  pageSize: number;
  total: number;
  href: (page: number) => string;
}) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const first = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const last = Math.min(page * pageSize, total);
  const link = 'rounded-md border px-3 py-1.5 hover:bg-muted';
  return (
    <nav
      aria-label="Paginación"
      className="flex flex-wrap items-center justify-between gap-3 text-sm"
    >
      <span className="text-muted-foreground">
        Mostrando {first}–{last} de {total}
      </span>
      <span className="flex items-center gap-2">
        {page > 1 ? (
          <Link href={href(page - 1)} className={link}>
            ← Anterior
          </Link>
        ) : null}
        <span className="text-muted-foreground">
          Página {page} de {pages}
        </span>
        {page < pages ? (
          <Link href={href(page + 1)} className={link}>
            Siguiente →
          </Link>
        ) : null}
      </span>
    </nav>
  );
}

/** The filters in force as chips, each one a link that drops it, plus «Quitar todos». */
export function ActiveFilters({
  filters,
  clearHref,
}: {
  filters: { label: string; value: string; removeHref: string }[];
  clearHref: string;
}) {
  if (filters.length === 0) return null;
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      <span className="text-muted-foreground">Filtros:</span>
      {filters.map((filter) => (
        <Link
          key={filter.label}
          href={filter.removeHref}
          aria-label={`Quitar el filtro ${filter.label}: ${filter.value}`}
          className="inline-flex items-center gap-1 rounded-full border bg-muted/50 px-2.5 py-0.5 hover:bg-muted"
        >
          <span className="text-muted-foreground">{filter.label}:</span> {filter.value}
          <span aria-hidden>×</span>
        </Link>
      ))}
      <Link href={clearHref} className="underline">
        Quitar todos
      </Link>
    </div>
  );
}
