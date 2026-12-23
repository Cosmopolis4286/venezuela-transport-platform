import { Check, Circle, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import { cn } from '@/lib/utils';

export interface HeroCheck {
  done: boolean;
  label: string;
  /** What to do when it is not done. */
  hint?: string;
  href?: string;
}

/**
 * The banner on top of each «Mi cuenta» section: what the section is, how it stands today (a
 * badge) and, when it has one, a short checklist of what is in order and what is missing.
 * Server-safe.
 */
export function AccountHero({
  icon: Icon,
  title,
  description,
  status,
  checks,
  children,
}: {
  icon: LucideIcon;
  title: string;
  description: string;
  status?: { label: string; tone: 'success' | 'warning' | 'secondary' };
  checks?: HeroCheck[];
  children?: ReactNode;
}) {
  return (
    <Card className="overflow-hidden p-0">
      <div aria-hidden className="h-14 bg-gradient-to-r from-navy via-navy to-teal" />
      <CardContent className="flex flex-col gap-4 px-6 pt-0 pb-6">
        <div className="-mt-7 flex flex-wrap items-start gap-4">
          <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl border-4 border-card bg-navy text-white shadow-sm">
            <Icon className="h-6 w-6" aria-hidden />
          </span>
          <div className="flex min-w-0 flex-1 flex-col gap-1 pt-8">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-xl font-semibold">{title}</h2>
              {status ? <Badge variant={status.tone}>{status.label}</Badge> : null}
            </div>
            <p className="text-sm text-muted-foreground">{description}</p>
          </div>
        </div>
        {checks?.length ? (
          <ul className="grid gap-2 sm:grid-cols-2">
            {checks.map((check) => {
              const row = (
                <>
                  {check.done ? (
                    <Check className="mt-0.5 h-4 w-4 shrink-0 text-success" aria-hidden />
                  ) : (
                    <Circle className="mt-0.5 h-4 w-4 shrink-0 text-warning" aria-hidden />
                  )}
                  <span className="flex flex-col">
                    <span className={cn('text-sm', !check.done && 'font-medium')}>
                      {check.label}
                      <span className="sr-only">{check.done ? ': listo' : ': pendiente'}</span>
                    </span>
                    {!check.done && check.hint ? (
                      <span className="text-xs text-muted-foreground">{check.hint}</span>
                    ) : null}
                  </span>
                </>
              );
              return (
                <li key={check.label}>
                  {!check.done && check.href ? (
                    <a
                      href={check.href}
                      className="flex gap-2 rounded-md p-2 hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                    >
                      {row}
                    </a>
                  ) : (
                    <div className="flex gap-2 p-2">{row}</div>
                  )}
                </li>
              );
            })}
          </ul>
        ) : null}
        {children}
      </CardContent>
    </Card>
  );
}
