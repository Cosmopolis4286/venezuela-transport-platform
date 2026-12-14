import type { CatalogTerminal } from '@vtp/shared-types';
import { Store } from 'lucide-react';
import type { Metadata } from 'next';
import { Suspense } from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { getMessages } from '@/i18n/locale';
import { getCatalogTerminals } from '@/lib/server/site';

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getMessages();
  return { title: t.catalog.terminals.title };
}

/** `/es/terminales`: active terminals grouped by state. */
export default function TerminalsPage() {
  return (
    <Suspense fallback={<div className="min-h-96" />}>
      <Terminals />
    </Suspense>
  );
}

async function Terminals() {
  const { t } = await getMessages();
  const c = t.catalog;
  const terminals = await getCatalogTerminals();
  const byState = new Map<string, CatalogTerminal[]>();
  for (const terminal of terminals) {
    byState.set(terminal.state, [...(byState.get(terminal.state) ?? []), terminal]);
  }
  return (
    <div className="container flex flex-col gap-8 py-10">
      <header>
        <h1 className="text-3xl font-bold tracking-tight">{c.terminals.title}</h1>
        <p className="mt-1 text-muted-foreground">{c.terminals.intro}</p>
      </header>
      {terminals.length === 0 ? <p className="text-muted-foreground">{c.terminals.empty}</p> : null}
      {[...byState].map(([state, items]) => (
        <section key={state} className="flex flex-col gap-3">
          <h2 className="text-xl font-semibold">{state}</h2>
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {items.map((terminal) => (
              <li key={terminal.id}>
                <Card className="h-full">
                  <CardContent className="flex flex-col gap-1 p-4">
                    <p className="flex items-center gap-2 font-semibold">
                      <Store className="h-4 w-4 text-primary" />
                      {terminal.name}
                    </p>
                    <p className="text-sm text-muted-foreground">
                      {[terminal.city, terminal.address].filter(Boolean).join(' · ')}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {terminal.routes} {c.terminals.routes}
                    </p>
                  </CardContent>
                </Card>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
