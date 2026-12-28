import {
  SUPPORT_BODY_MAX,
  SUPPORT_CATEGORY_LABELS,
  SUPPORT_TICKET_STATUS_LABELS,
  localPhone,
  type AdminSupportTicketDetail,
} from '@vtp/shared-types';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { PageTitle } from '@/components/layout/page-header';
import { ActionForm, SubmitButton } from '@/components/portal/action-form';
import { SupportThread } from '@/components/portal/support-thread';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardTitle } from '@/components/ui/card';
import { Textarea } from '@/components/ui/input';
import { LoadingBlock } from '@/components/ui/loading-block';
import { formatDateTime } from '@/lib/labels';
import { ApiError, apiFetch } from '@/lib/server/api';
import { requirePlatformPermission } from '@/lib/server/session';
import { closeSupportRequest, replySupportRequest } from '../../actions';

export const metadata: Metadata = { title: 'Solicitud de soporte' };

export default function SupportRequestAdminPage({ params }: PageProps<'/admin/support/[id]'>) {
  return (
    <Suspense fallback={<LoadingBlock />}>
      <Thread params={params} />
    </Suspense>
  );
}

async function Thread({ params }: { params: Promise<{ id: string }> }) {
  await requirePlatformPermission('support.manage');
  const { id } = await params;
  let ticket: AdminSupportTicketDetail;
  try {
    ticket = await apiFetch<AdminSupportTicketDetail>(
      `/admin/support/tickets/${encodeURIComponent(id)}`,
    );
  } catch (error) {
    if (error instanceof ApiError && (error.status === 404 || error.status === 400)) notFound();
    throw error;
  }
  const { requester } = ticket;
  return (
    <>
      <PageTitle>{ticket.subject}</PageTitle>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <Badge
          variant={
            ticket.status === 'open'
              ? 'warning'
              : ticket.status === 'answered'
                ? 'success'
                : 'secondary'
          }
        >
          {SUPPORT_TICKET_STATUS_LABELS[ticket.status]}
        </Badge>
        <span className="font-mono text-muted-foreground">{ticket.code}</span>
        <span className="text-muted-foreground">
          · {SUPPORT_CATEGORY_LABELS[ticket.category]} · {formatDateTime(ticket.createdAt)}
        </span>
      </div>
      <Card>
        <CardContent className="flex flex-col gap-1 p-4 text-sm">
          <CardTitle>{requester.name}</CardTitle>
          <p className="text-muted-foreground">
            {[requester.email, requester.phone ? localPhone(requester.phone) : null]
              .filter(Boolean)
              .join(' · ') || 'Sin datos de contacto'}
            {' · '}Escribe desde la app{' '}
            {ticket.app === 'transport' ? 'de transporte' : 'de pasajeros / web'}
          </p>
          {ticket.organization ? (
            <p>
              Empresa: <span className="font-medium">{ticket.organization.name}</span>
            </p>
          ) : null}
          {ticket.bookingCode ? (
            <p>
              Reserva:{' '}
              <Link
                href={`/admin/bookings?code=${encodeURIComponent(ticket.bookingCode)}`}
                className="font-mono text-primary hover:underline"
              >
                {ticket.bookingCode}
              </Link>
            </p>
          ) : null}
          {ticket.rating ? (
            <p>
              Valoración: {'★'.repeat(ticket.rating.stars)}
              {'☆'.repeat(5 - ticket.rating.stars)}
              {ticket.rating.comment ? ` · «${ticket.rating.comment}»` : ''}
            </p>
          ) : null}
        </CardContent>
      </Card>
      <Card>
        <CardContent className="p-6">
          <SupportThread messages={ticket.messages} viewer="staff" />
        </CardContent>
      </Card>
      {ticket.status !== 'closed' ? (
        <Card>
          <CardContent className="flex flex-col gap-3 p-6">
            <CardTitle>Responder</CardTitle>
            <ActionForm
              action={replySupportRequest}
              hidden={{ ticketId: ticket.id }}
              resetOnSuccess
            >
              <Textarea
                name="body"
                required
                rows={5}
                maxLength={SUPPORT_BODY_MAX}
                aria-label="Tu respuesta"
                placeholder="Escribe la respuesta. La persona la verá como «Soporte VTP», sin tu nombre."
              />
              <SubmitButton>Enviar respuesta</SubmitButton>
            </ActionForm>
            <ActionForm action={closeSupportRequest} hidden={{ ticketId: ticket.id }}>
              <SubmitButton
                confirm="Se cierra la solicitud sin enviar ninguna respuesta a la persona."
                confirmTitle="¿Cerrar sin responder?"
                confirmLabel="Sí, cerrar"
                variant="outline"
              >
                Cerrar sin responder
              </SubmitButton>
            </ActionForm>
          </CardContent>
        </Card>
      ) : null}
      <Link href="/admin/support" className="text-sm font-medium text-primary hover:underline">
        ← Volver a la bandeja
      </Link>
    </>
  );
}
