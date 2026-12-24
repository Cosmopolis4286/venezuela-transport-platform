import {
  HELP_SUGGESTION_MESSAGE,
  SUPPORT_CATEGORY_LABELS,
  SUPPORT_RESPONSE_HINT,
  SUPPORT_TICKET_STATUS_LABELS,
  todayInVenezuela,
  whatsappLink,
  type HelpAudience,
  type HelpEntry,
  type SupportTicketSummary,
} from '@vtp/shared-types';
import { Lightbulb, MessageCircle, MessageSquarePlus, Ticket } from 'lucide-react';
import Link from 'next/link';
import { PageTitle } from '@/components/layout/page-header';
import { HelpBrowser } from '@/components/portal/help-browser';
import { SupportRequestForm } from '@/components/portal/support-request-form';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardTitle } from '@/components/ui/card';
import { isRecentNews, newsDateLabel, sortNews } from '@/lib/help-news';
import { formatDateTime } from '@/lib/labels';
import { apiRequest } from '@/lib/server/api';
import { getSupport } from '@/lib/server/network';

const STATUS_STYLE = { open: 'warning', answered: 'success', closed: 'secondary' } as const;

/**
 * Help center (ADR-171, ADR-172, ADR-237): search over the FAQ and guides, support requests with
 * their answers (so the person always knows where theirs stands), WhatsApp as the quick way, and
 * the news. The platform edits the content in the admin panel.
 */
export async function HelpCenter({ audience }: { audience: HelpAudience }) {
  const number = (await getSupport()).whatsapp;
  const [entries, tickets] = await Promise.all([
    apiRequest<HelpEntry[]>(`/help?audience=${audience}&locale=es`, { auth: false }),
    apiRequest<SupportTicketSummary[]>('/me/support/tickets').catch(
      () => [] as SupportTicketSummary[],
    ),
  ]);
  const faq = entries.filter((entry) => entry.kind === 'faq');
  const guides = entries.filter((entry) => entry.kind === 'guide');
  const today = todayInVenezuela();
  const news = sortNews(entries.filter((entry) => entry.kind === 'news'));
  const waiting = tickets.filter((ticket) => ticket.status !== 'closed');
  const unread = tickets.filter((ticket) => ticket.unread).length;
  return (
    <>
      <div className="flex flex-col gap-2">
        <PageTitle>Ayuda y soporte</PageTitle>
        <p className="text-sm text-muted-foreground">
          Busca una respuesta, o escríbenos y sigue tu solicitud aquí hasta que se resuelva.
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <QuickAction
          href="#nueva"
          icon={<MessageSquarePlus className="h-5 w-5" />}
          title="Escribir a soporte"
          text="Abre una solicitud y sigue la respuesta."
        />
        <QuickAction
          href="#solicitudes"
          icon={<Ticket className="h-5 w-5" />}
          title="Mis solicitudes"
          text={
            tickets.length === 0
              ? 'Aún no tienes ninguna.'
              : `${waiting.length} abierta${waiting.length === 1 ? '' : 's'}${unread ? ` · ${unread} con respuesta nueva` : ''}`
          }
          highlight={unread > 0}
        />
        {number ? (
          <QuickAction
            href={whatsappLink(number, 'Hola, necesito ayuda con la plataforma VTP.')}
            icon={<MessageCircle className="h-5 w-5" />}
            title="WhatsApp"
            text="Para algo urgente."
            external
          />
        ) : (
          <QuickAction
            href={`#nueva`}
            icon={<Lightbulb className="h-5 w-5" />}
            title="Enviar una sugerencia"
            text="Dinos cómo mejorar."
          />
        )}
      </div>

      <HelpBrowser
        faq={faq.map((entry) => ({ id: entry.id, title: entry.title, body: entry.body }))}
        guides={guides.map((entry) => ({ id: entry.id, title: entry.title, body: entry.body }))}
      />

      <section
        id="solicitudes"
        className="flex scroll-mt-20 flex-col gap-3"
        aria-labelledby="mis-solicitudes"
      >
        <h2 id="mis-solicitudes" className="text-lg font-semibold text-navy dark:text-foreground">
          Mis solicitudes
        </h2>
        {tickets.length === 0 ? (
          <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">
            Cuando escribas a soporte, tu solicitud aparece aquí con su estado y la respuesta.
          </p>
        ) : (
          <ul className="flex flex-col gap-2">
            {tickets.map((ticket) => (
              <li key={ticket.id}>
                <Link
                  href={`/portal/help/requests/${ticket.id}`}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-card p-4 transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                >
                  <span className="flex min-w-0 flex-col">
                    <span className="flex items-center gap-2 font-medium">
                      {ticket.unread ? (
                        <span
                          className="h-2 w-2 shrink-0 rounded-full bg-primary"
                          role="img"
                          aria-label="Respuesta nueva"
                        />
                      ) : null}
                      <span className="truncate">{ticket.subject}</span>
                    </span>
                    <span className="text-xs text-muted-foreground">
                      <span className="font-mono">{ticket.code}</span> ·{' '}
                      {SUPPORT_CATEGORY_LABELS[ticket.category]} ·{' '}
                      {formatDateTime(ticket.updatedAt)}
                    </span>
                  </span>
                  <Badge variant={STATUS_STYLE[ticket.status]}>
                    {SUPPORT_TICKET_STATUS_LABELS[ticket.status]}
                  </Badge>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <Card id="nueva" className="scroll-mt-20">
        <CardContent className="flex flex-col gap-4 p-6">
          <div className="flex flex-col gap-1">
            <CardTitle>Escribir a soporte</CardTitle>
            <CardDescription>
              Si algo no funciona, tienes una duda o una idea para mejorar la plataforma.{' '}
              {SUPPORT_RESPONSE_HINT}
            </CardDescription>
          </div>
          <SupportRequestForm />
          {number ? (
            <p className="text-sm text-muted-foreground">
              ¿Es urgente?{' '}
              <a
                href={whatsappLink(number, 'Hola, necesito ayuda con la plataforma VTP.')}
                target="_blank"
                rel="noopener noreferrer"
                className="font-medium text-primary hover:underline"
              >
                Escríbenos por WhatsApp
              </a>{' '}
              o{' '}
              <a
                href={whatsappLink(number, HELP_SUGGESTION_MESSAGE)}
                target="_blank"
                rel="noopener noreferrer"
                className="font-medium text-primary hover:underline"
              >
                envía una sugerencia por ahí
              </a>
              .
            </p>
          ) : null}
        </CardContent>
      </Card>

      <section className="flex flex-col gap-3" aria-labelledby="novedades">
        <h2 id="novedades" className="text-lg font-semibold text-navy dark:text-foreground">
          Novedades
        </h2>
        {news.length === 0 ? (
          <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">
            Aún no hay novedades.
          </p>
        ) : null}
        {news.map((item) => (
          <Card key={item.id}>
            <CardContent className="flex flex-col gap-1 p-4">
              <div className="flex flex-wrap items-center gap-2">
                <CardTitle>{item.title}</CardTitle>
                {isRecentNews(item.date, today) ? <Badge>Nuevo</Badge> : null}
              </div>
              {item.date ? (
                <p className="text-xs text-muted-foreground">{newsDateLabel(item.date)}</p>
              ) : null}
              <p className="text-sm whitespace-pre-line">{item.body}</p>
            </CardContent>
          </Card>
        ))}
      </section>
    </>
  );
}

function QuickAction({
  href,
  icon,
  title,
  text,
  external = false,
  highlight = false,
}: {
  href: string;
  icon: React.ReactNode;
  title: string;
  text: string;
  external?: boolean;
  highlight?: boolean;
}) {
  const className = `flex items-start gap-3 rounded-xl border bg-card p-4 transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none ${highlight ? 'border-primary' : ''}`;
  const body = (
    <>
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
        {icon}
      </span>
      <span className="flex flex-col">
        <span className="text-sm font-semibold">{title}</span>
        <span className="text-xs text-muted-foreground">{text}</span>
      </span>
    </>
  );
  return external ? (
    <a href={href} target="_blank" rel="noopener noreferrer" className={className}>
      {body}
    </a>
  ) : (
    <a href={href} className={className}>
      {body}
    </a>
  );
}
