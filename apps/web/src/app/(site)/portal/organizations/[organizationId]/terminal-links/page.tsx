import {
  TERMINAL_LINK_STATUS_LABELS,
  type OrganizationMembershipSummary,
  type TerminalLink,
} from '@vtp/shared-types';
import { Suspense } from 'react';
import { PageTitle } from '@/components/layout/page-header';
import { ActionForm, SubmitButton } from '@/components/portal/action-form';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardTitle } from '@/components/ui/card';
import { Select } from '@/components/ui/input';
import { formatDate } from '@/lib/labels';
import { apiFetch } from '@/lib/server/api';
import { countByStatus, linkSummary, sortLinks } from '@/lib/terminal-links';
import { acceptTerminalLink, endTerminalLink, requestTerminalLink } from './actions';
import { LoadingBlock } from '@/components/ui/loading-block';

export default function TerminalLinksPage({
  params,
}: PageProps<'/portal/organizations/[organizationId]/terminal-links'>) {
  return (
    <Suspense fallback={<LoadingBlock />}>
      <Links params={params} />
    </Suspense>
  );
}

/**
 * Which lines operate at which terminal (ADR-091). A line asks, the terminal accepts, and either
 * side can end it; only an active link lets the terminal read the line's QR codes.
 */
async function Links({ params }: { params: Promise<{ organizationId: string }> }) {
  const { organizationId } = await params;
  const base = `/organizations/${encodeURIComponent(organizationId)}`;
  const { organization, permissions } = await apiFetch<OrganizationMembershipSummary>(base);
  if (!permissions.includes('organization.manage')) {
    return (
      <p className="text-sm text-muted-foreground">
        Solo quien administra la organización puede gestionar los vínculos con terminales.
      </p>
    );
  }
  const isTerminal = organization.type === 'terminal';
  const [links, terminals] = await Promise.all([
    apiFetch<TerminalLink[]>(`${base}/terminal-links`),
    isTerminal
      ? Promise.resolve([])
      : apiFetch<{ id: string; name: string }[]>(`${base}/terminal-links/terminals`),
  ]);
  const open = sortLinks(links.filter((l) => l.status !== 'ended'));
  const summary = linkSummary(isTerminal, countByStatus(links));
  const taken = new Set(open.map((l) => l.terminal.id));
  const available = terminals.filter((t) => !taken.has(t.id));
  const ended = links.filter((l) => l.status === 'ended');

  const row = (link: TerminalLink) => {
    const other = isTerminal ? link.line : link.terminal;
    return (
      <li key={link.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
        <div>
          <p className="font-medium">{other.name}</p>
          <p className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <Badge variant={link.status === 'active' ? 'success' : 'warning'}>
              {TERMINAL_LINK_STATUS_LABELS[link.status]}
            </Badge>
            pedido el {formatDate(link.createdAt)}
            {link.acceptedAt ? ` · aceptado el ${formatDate(link.acceptedAt)}` : ''}
          </p>
        </div>
        {link.status !== 'ended' ? (
          <div className="flex gap-2">
            {isTerminal && link.status === 'pending' ? (
              <ActionForm
                action={acceptTerminalLink}
                hidden={{ organizationId, linkId: link.id }}
                className="flex-row"
              >
                <SubmitButton size="sm">Aceptar</SubmitButton>
              </ActionForm>
            ) : null}
            <ActionForm
              action={endTerminalLink}
              hidden={{ organizationId, linkId: link.id }}
              className="flex-row"
            >
              <SubmitButton
                confirm={
                  link.status === 'pending'
                    ? isTerminal
                      ? 'Se rechaza la solicitud de vínculo.'
                      : 'Se cancela tu solicitud de vínculo.'
                    : 'Se termina el vínculo con esta empresa.'
                }
                confirmLabel="Sí, continuar"
                size="sm"
                variant="outline"
              >
                {link.status === 'pending' ? (isTerminal ? 'Rechazar' : 'Cancelar') : 'Terminar'}
              </SubmitButton>
            </ActionForm>
          </div>
        ) : null}
      </li>
    );
  };

  return (
    <>
      <div className="flex flex-col gap-2">
        <PageTitle>Terminales vinculados</PageTitle>
        <p className="text-sm text-muted-foreground">
          {isTerminal
            ? 'Las líneas vinculadas a tu terminal te dejan leer los QR de su personal y de sus vehículos. Acepta solo a las líneas que operan aquí; puedes terminar un vínculo cuando quieras.'
            : 'Un terminal vinculado puede leer los QR de tu personal y de tus vehículos para acreditarlos. El terminal debe aceptar tu solicitud y cualquiera de los dos puede terminarla.'}
        </p>
      </div>

      {summary ? (
        <p className="rounded-md border px-3 py-2 text-sm font-medium" aria-live="polite">
          {summary}
        </p>
      ) : null}

      {!isTerminal ? (
        <Card>
          <CardContent className="flex flex-col gap-3 p-6">
            <CardTitle>Pedir vínculo a un terminal</CardTitle>
            {available.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                No hay terminales disponibles para pedir.
              </p>
            ) : (
              <ActionForm action={requestTerminalLink} hidden={{ organizationId }} resetOnSuccess>
                <div className="flex gap-2">
                  <Select
                    name="terminalOrganizationId"
                    aria-label="Terminal"
                    className="w-64"
                    required
                  >
                    {available.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </Select>
                  <SubmitButton>Pedir vínculo</SubmitButton>
                </div>
              </ActionForm>
            )}
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardContent className="flex flex-col gap-1 p-6">
          <CardTitle>{isTerminal ? 'Líneas' : 'Vínculos'}</CardTitle>
          {open.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Todavía no hay vínculos.
              {isTerminal
                ? ' Cuando una línea te lo pida, aparecerá aquí para que la aceptes.'
                : ' Pide el vínculo al terminal donde operas.'}
            </p>
          ) : (
            <ul className="divide-y">{open.map(row)}</ul>
          )}
        </CardContent>
      </Card>

      {ended.length > 0 ? (
        <details className="text-sm">
          <summary className="cursor-pointer text-muted-foreground">
            Vínculos terminados ({ended.length})
          </summary>
          <ul className="divide-y">{ended.map(row)}</ul>
        </details>
      ) : null}
    </>
  );
}
