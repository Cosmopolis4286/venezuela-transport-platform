'use client';

import { helpSteps } from '@vtp/shared-types';
import { Search } from 'lucide-react';
import { useId, useState } from 'react';
import { Input } from '@/components/ui/input';

interface Item {
  id: string;
  title: string;
  body: string;
}

const normalize = (text: string) =>
  text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

/** Does every word typed appear in the title or the text (accents and case aside)? */
function matches(item: Item, query: string): boolean {
  const haystack = normalize(`${item.title} ${item.body}`);
  return normalize(query)
    .split(/\s+/)
    .filter(Boolean)
    .every((word) => haystack.includes(word));
}

/** Search over the FAQ and the guides, as you type. */
export function HelpBrowser({ faq, guides }: { faq: Item[]; guides: Item[] }) {
  const [query, setQuery] = useState('');
  const id = useId();
  const shownFaq = faq.filter((item) => matches(item, query));
  const shownGuides = guides.filter((item) => matches(item, query));
  const none = query.trim() !== '' && shownFaq.length === 0 && shownGuides.length === 0;
  return (
    <div className="flex flex-col gap-6">
      <div className="relative">
        <label htmlFor={`${id}-q`} className="sr-only">
          Buscar en la ayuda
        </label>
        <Search
          className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted-foreground"
          aria-hidden
        />
        <Input
          id={`${id}-q`}
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Busca una respuesta: pagar, cancelar, boleto…"
          className="pl-9"
          autoComplete="off"
        />
      </div>
      <p className="sr-only" role="status">
        {query.trim() ? `${shownFaq.length + shownGuides.length} resultados` : ''}
      </p>

      {none ? (
        <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">
          No encontramos nada para «{query.trim()}». Prueba con otras palabras o{' '}
          <a href="#nueva" className="font-medium text-primary underline">
            escríbenos tu pregunta
          </a>
          .
        </p>
      ) : null}

      {shownFaq.length > 0 ? (
        <section className="flex flex-col gap-3" aria-labelledby="faq">
          <h2 id="faq" className="text-lg font-semibold text-navy dark:text-foreground">
            Preguntas frecuentes
          </h2>
          {shownFaq.map((item) => (
            <details
              key={item.id}
              open={query.trim() !== '' ? true : undefined}
              className="rounded-lg border bg-card p-4 [&_summary]:cursor-pointer"
            >
              <summary className="font-medium">{item.title}</summary>
              <p className="mt-2 whitespace-pre-line text-sm text-muted-foreground">{item.body}</p>
            </details>
          ))}
        </section>
      ) : null}

      {shownGuides.length > 0 ? (
        <section className="flex flex-col gap-3" aria-labelledby="guias">
          <h2 id="guias" className="text-lg font-semibold text-navy dark:text-foreground">
            Guías paso a paso
          </h2>
          {shownGuides.map((guide) => (
            <details
              key={guide.id}
              open={query.trim() !== '' ? true : undefined}
              className="rounded-lg border bg-card p-4 [&_summary]:cursor-pointer"
            >
              <summary className="font-medium">{guide.title}</summary>
              <ol className="mt-3 list-decimal space-y-1 pl-5 text-sm">
                {helpSteps(guide.body).map((step) => (
                  <li key={step}>{step}</li>
                ))}
              </ol>
            </details>
          ))}
        </section>
      ) : null}
    </div>
  );
}
