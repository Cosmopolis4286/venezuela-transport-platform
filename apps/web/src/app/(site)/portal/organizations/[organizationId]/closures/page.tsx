import {
  formatPaymentAmount,
  TRIP_CLOSURE_DISCREPANCY_LABELS,
  type OrganizationMembershipSummary,
  type TripClosure,
} from '@vtp/shared-types';
import Link from 'next/link';
import { Suspense } from 'react';
import { PageTitle } from '@/components/layout/page-header';
import { ActionForm, SubmitButton } from '@/components/portal/action-form';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardTitle } from '@/components/ui/card';
import { Textarea } from '@/components/ui/input';
import { formatDate } from '@/lib/labels';
import { apiFetch } from '@/lib/server/api';
import { requireOrganizationPermission } from '@/lib/server/organization-access';
import { reviewClosure } from './actions';
import { LoadingBlock } from '@/components/ui/loading-block';

export default function ClosuresPage({
  params,
}: PageProps<'/portal/organizations/[organizationId]/closures'>) {
  return (
    <Suspense fallback={<LoadingBlock />}>
      <Closures params={params} />
    </Suspense>
  );
}

const money = (items: { currency: 'USD' | 'VES'; amount: string }[]) =>
  items.length ? items.map((i) => formatPaymentAmount(i.amount, i.currency)).join(' · ') : '—';

async function Closures({ params }: { params: Promise<{ organizationId: string }> }) {
  const { organizationId } = await params;
  const { permissions } = await requireOrganizationPermission(organizationId, 'reports.view');
  const base = `/organizations/${encodeURIComponent(organizationId)}`;
  const [{ organization }, closures] = await Promise.all([
    apiFetch<OrganizationMembershipSummary>(base),
    apiFetch<TripClosure[]>(`${base}/trip-closures`),
  ]);
  const canReview = permissions.includes('finance.manage');
  const open = closures.filter((c) => c.status === 'review');
  const rest = closures.filter((c) => c.status !== 'review');

  return (
    <>
      <div className="flex flex-col gap-2">
        <Link
          href={`/portal/organizations/${organization.id}`}
          className="text-sm text-muted-foreground hover:underline"
        >
          ← {organization.tradeName ?? organization.legalName}
        </Link>
        <PageTitle>Cierres de caja</PageTitle>
        <p className="text-sm text-muted-foreground">
          Al terminar cada viaje el conductor declara el efectivo que tiene. Aquí ves lo que no
          cuadra con las reservas de pago a bordo, las ventas en efectivo y los abordajes.
        </p>
      </div>
      <Card>
        <CardContent className="flex flex-col gap-4 p-6">
          <CardTitle>Por revisar ({open.length})</CardTitle>
          {open.length === 0 ? (
            <CardDescription>No hay cierres con diferencias por revisar.</CardDescription>
          ) : (
            <ul className="flex flex-col divide-y">
              {open.map((closure) => (
                <ClosureRow
                  key={closure.id}
                  closure={closure}
                  organizationId={organization.id}
                  canReview={canReview}
                />
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
      <Card>
        <CardContent className="flex flex-col gap-4 p-6">
          <CardTitle>Anteriores</CardTitle>
          {rest.length === 0 ? (
            <CardDescription>Todavía no hay cierres.</CardDescription>
          ) : (
            <ul className="flex flex-col divide-y">
              {rest.map((closure) => (
                <ClosureRow
                  key={closure.id}
                  closure={closure}
                  organizationId={organization.id}
                  canReview={false}
                />
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </>
  );
}

function ClosureRow({
  closure,
  organizationId,
  canReview,
}: {
  closure: TripClosure;
  organizationId: string;
  canReview: boolean;
}) {
  return (
    <li className="flex flex-col gap-2 py-4">
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant={closure.status === 'review' ? 'warning' : 'success'}>
          {closure.status === 'review'
            ? 'Por revisar'
            : closure.status === 'reviewed'
              ? 'Revisado'
              : 'Cuadra'}
        </Badge>
        <span className="font-medium">{closure.route.name}</span>
        <span className="text-sm text-muted-foreground">
          {formatDate(`${closure.serviceDate}T12:00:00Z`)}
          {closure.closedBy ? ` · conductor ${closure.closedBy}` : ''}
        </span>
      </div>
      <p className="text-sm text-muted-foreground">
        Abordaron {closure.manifest.boarded} de {closure.manifest.passengers} · esperado{' '}
        {money(closure.expectedCash)} · declarado {money(closure.declaredCash)}
      </p>
      {closure.discrepancies.length ? (
        <ul className="flex flex-wrap gap-2">
          {closure.discrepancies.map((d) => (
            <li key={`${d.kind}-${d.currency ?? ''}`}>
              <Badge variant="destructive">
                {TRIP_CLOSURE_DISCREPANCY_LABELS[d.kind]}
                {d.amount && d.currency ? `: ${formatPaymentAmount(d.amount, d.currency)}` : ''}
                {d.count ? `: ${d.count}` : ''}
              </Badge>
            </li>
          ))}
        </ul>
      ) : null}
      {closure.notes ? <p className="text-sm">«{closure.notes}»</p> : null}
      {closure.status === 'reviewed' ? (
        <p className="text-sm text-muted-foreground">
          Revisión ({formatDate(closure.reviewedAt!)}): {closure.reviewNotes}
        </p>
      ) : closure.status === 'review' && canReview ? (
        <ActionForm action={reviewClosure} hidden={{ organizationId, closureId: closure.id }}>
          <div className="flex flex-wrap items-end gap-2">
            <Textarea
              name="notes"
              required
              minLength={3}
              maxLength={500}
              rows={2}
              className="max-w-lg"
              placeholder="Qué pasó y cómo se resolvió"
              aria-label="Nota de la revisión"
            />
            <SubmitButton size="sm">Marcar revisado</SubmitButton>
          </div>
        </ActionForm>
      ) : null}
    </li>
  );
}
