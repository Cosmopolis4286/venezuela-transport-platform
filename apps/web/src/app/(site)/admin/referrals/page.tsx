import type { AdminReferralSettings } from '@vtp/shared-types';
import type { Metadata } from 'next';
import Link from 'next/link';
import { PageTitle } from '@/components/layout/page-header';
import { PortalStat, PortalStats } from '@/components/layout/portal-stat';
import { ActionForm, SubmitButton } from '@/components/portal/action-form';
import { Card, CardContent, CardTitle } from '@/components/ui/card';
import { apiFetch } from '@/lib/server/api';
import { requirePlatformPermission } from '@/lib/server/session';
import { saveReferralSettings } from './actions';

export const metadata: Metadata = { title: 'Programa de invitaciones' };

/** On/off switch of the referral program, off by default (ADR-113). */
export default async function ReferralsAdminPage() {
  await requirePlatformPermission('finance.manage');
  const { enabled, stats } = await apiFetch<AdminReferralSettings>('/admin/referrals');
  const rows: [string, number][] = [
    ['Códigos creados', stats.codes],
    ['Invitaciones aceptadas', stats.referrals],
    ['Invitaciones premiadas', stats.rewarded],
    ['Créditos entregados', stats.creditsIssued],
    ['Créditos usados', stats.creditsUsed],
  ];
  return (
    <>
      <div className="flex flex-col gap-2">
        <Link href="/admin" className="text-sm text-muted-foreground hover:underline">
          ← Administración
        </Link>
        <PageTitle>Programa de invitaciones</PageTitle>
        <p className="text-sm text-muted-foreground">
          Quien invita y quien es invitado no pagan el cargo por servicio en una reserva. Mientras
          esté desactivado, nadie ve ni puede usar códigos y todas las reservas pagan el cargo. Los
          créditos ya ganados se conservan y vuelven a servir si lo activas de nuevo.
        </p>
      </div>
      <Card>
        <CardContent className="flex flex-col gap-4 p-6">
          <CardTitle>Estado: {enabled ? 'activo' : 'desactivado'}</CardTitle>
          <ActionForm action={saveReferralSettings}>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" name="enabled" defaultChecked={enabled} />
              Programa de invitaciones activo
            </label>
            <SubmitButton
              confirm={
                enabled
                  ? 'Si desmarcas la casilla, nadie podrá ver ni usar códigos y todas las reservas pagarán el cargo por servicio. Si la dejas marcada, no cambia nada.'
                  : undefined
              }
              confirmTitle="¿Guardar el programa de invitaciones?"
              confirmLabel="Sí, guardar"
            >
              Guardar
            </SubmitButton>
          </ActionForm>
        </CardContent>
      </Card>
      <PortalStats>
        {rows.map(([label, value]) => (
          <PortalStat key={label} label={label} value={value} />
        ))}
      </PortalStats>
    </>
  );
}
