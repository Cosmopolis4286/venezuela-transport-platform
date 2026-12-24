import {
  SUPPORT_BODY_MAX,
  SUPPORT_CATEGORY_LABELS,
  SUPPORT_RESPONSE_HINT,
  SUPPORT_TICKET_STATUS_LABELS,
  type SupportTicketDetail,
} from '@vtp/shared-types';
import { CircleCheck, Clock, MessageCircleReply } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { PageTitle } from '@/components/layout/page-header';
import { ActionForm, SubmitButton } from '@/components/portal/action-form';
import { AutoRefresh } from '@/components/portal/auto-refresh';
import { SupportThread } from '@/components/portal/support-thread';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardTitle } from '@/components/ui/card';
import { Textarea } from '@/components/ui/input';
import { LoadingBlock } from '@/components/ui/loading-block';
import { formatDateTime } from '@/lib/labels';
import { ApiError, apiFetch } from '@/lib/server/api';
import { notFound } from 'next/navigation';
import { closeSupportTicket, rateSupportTicket, replySupportTicket } from '../../actions';

export const metadata: Metadata = { title: 'Tu solicitud' };

export default function SupportRequestPage({
  params,
  searchParams,
}: PageProps<'/portal/help/requests/[id]'>) {
  return (
    <Suspense fallback={<LoadingBlock />}>
      <Request params={params} searchParams={searchParams} />
    </Suspense>
  );
}

const STATUS_STYLE = { open: 'warning', answered: 'success', closed: 'secondary' } as const;

async function Request({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  const justCreated = (await searchParams).new === '1';
  let ticket: SupportTicketDetail;
  try {
    ticket = await apiFetch<SupportTicketDetail>(`/me/support/tickets/${encodeURIComponent(id)}`);
  } catch (error) {
    if (error instanceof ApiError && (error.status === 404 || error.status === 400)) notFound();
    throw error;
  }
  const closed = ticket.status === 'closed';
  return (
    <>
      {/* Support may answer while the page is open. */}
      {!closed ? <AutoRefresh seconds={30} /> : null}
      <PageTitle>{ticket.subject}</PageTitle>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <Badge variant={STATUS_STYLE[ticket.status]}>
          {SUPPORT_TICKET_STATUS_LABELS[ticket.status]}
        </Badge>
        <span className="font-mono text-muted-foreground">{ticket.code}</span>
        <span className="text-muted-foreground">
          · {SUPPORT_CATEGORY_LABELS[ticket.category]} · {formatDateTime(ticket.createdAt)}
        </span>
        {ticket.bookingCode ? (
          <span className="text-muted-foreground">· Reserva {ticket.bookingCode}</span>
        ) : null}
      </div>

      {justCreated ? (
        <Card className="border-primary/30 bg-primary/5">
          <CardContent className="flex items-start gap-3 p-4 text-sm">
            <CircleCheck className="mt-0.5 h-5 w-5 shrink-0 text-success" aria-hidden />
            <div>
              <p className="font-medium">Recibimos tu solicitud {ticket.code}.</p>
              <p className="text-muted-foreground">{SUPPORT_RESPONSE_HINT}</p>
            </div>
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardContent className="flex flex-col gap-5 p-6">
          <SupportThread messages={ticket.messages} viewer="person" />
          {ticket.status === 'open' ? (
            <p className="flex items-center gap-2 text-sm text-muted-foreground">
              <Clock className="h-4 w-4" aria-hidden /> Soporte todavía no responde.{' '}
              {SUPPORT_RESPONSE_HINT}
            </p>
          ) : null}
          {ticket.status === 'answered' ? (
            <p className="flex items-center gap-2 text-sm text-muted-foreground">
              <MessageCircleReply className="h-4 w-4" aria-hidden /> Soporte te respondió. Si te
              sirvió, marca la solicitud como resuelta; si no, contesta aquí abajo.
            </p>
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardContent className="flex flex-col gap-3 p-6">
          <CardTitle>{closed ? 'Reabrir la solicitud' : 'Escribe tu respuesta'}</CardTitle>
          {closed ? (
            <CardDescription>
              Si el problema sigue, escribe aquí y la solicitud vuelve a abrirse.
            </CardDescription>
          ) : null}
          <ActionForm action={replySupportTicket} hidden={{ ticketId: ticket.id }} resetOnSuccess>
            <Textarea
              name="body"
              required
              rows={4}
              maxLength={SUPPORT_BODY_MAX}
              aria-label="Tu mensaje"
              placeholder="Cuéntanos más…"
            />
            <SubmitButton>{closed ? 'Reabrir y enviar' : 'Enviar'}</SubmitButton>
          </ActionForm>
        </CardContent>
      </Card>

      {!closed ? (
        <ActionForm action={closeSupportTicket} hidden={{ ticketId: ticket.id }}>
          <SubmitButton
            variant="outline"
            confirm="¿Ya se resolvió? La solicitud se cierra, y si el problema vuelve puedes reabrirla."
          >
            Ya se resolvió
          </SubmitButton>
        </ActionForm>
      ) : (
        <Rating ticket={ticket} />
      )}

      <Link
        href="/portal/help#solicitudes"
        className="text-sm font-medium text-primary hover:underline"
      >
        ← Volver a Ayuda y soporte
      </Link>
    </>
  );
}

/** How the help went: stars and an optional comment, once the request is closed. */
function Rating({ ticket }: { ticket: SupportTicketDetail }) {
  if (ticket.rating) {
    return (
      <Card>
        <CardContent className="flex flex-col gap-1 p-6 text-sm">
          <p className="font-medium">
            Tu valoración: {'★'.repeat(ticket.rating.stars)}
            {'☆'.repeat(5 - ticket.rating.stars)}
          </p>
          {ticket.rating.comment ? (
            <p className="text-muted-foreground">«{ticket.rating.comment}»</p>
          ) : null}
        </CardContent>
      </Card>
    );
  }
  return (
    <Card>
      <CardContent className="flex flex-col gap-3 p-6">
        <CardTitle>¿Cómo te fue con soporte?</CardTitle>
        <ActionForm action={rateSupportTicket} hidden={{ ticketId: ticket.id }}>
          <fieldset className="flex flex-wrap gap-2">
            <legend className="sr-only">Estrellas</legend>
            {[1, 2, 3, 4, 5].map((stars) => (
              <label
                key={stars}
                className="flex cursor-pointer items-center gap-1 rounded-md border px-3 py-2 text-sm has-[:checked]:border-primary has-[:checked]:bg-primary/5 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring"
              >
                <input type="radio" name="stars" value={stars} required className="sr-only" />
                {stars} {stars === 1 ? 'estrella' : 'estrellas'}
              </label>
            ))}
          </fieldset>
          <Textarea
            name="comment"
            rows={2}
            maxLength={500}
            aria-label="Comentario"
            placeholder="¿Algo que quieras agregar? (opcional)"
          />
          <SubmitButton>Enviar valoración</SubmitButton>
        </ActionForm>
      </CardContent>
    </Card>
  );
}
