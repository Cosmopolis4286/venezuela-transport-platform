import { BLOCK_REASON_MAX, BLOCK_REASON_MIN, type AdminAccount } from '@vtp/shared-types';
import Link from 'next/link';
import { ActionForm, SubmitButton } from '@/components/portal/action-form';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { formatDate } from '@/lib/labels';
import { blockAccount, unblockAccount } from './actions';

export function AccountCard({ account }: { account: AdminAccount }) {
  const blocked = account.status === 'suspended';
  return (
    <Card>
      <CardContent className="flex flex-col gap-4 p-6">
        <div className="flex flex-wrap items-center gap-2">
          <CardTitle>
            <Link href={`/admin/accounts/${account.userId}`} className="hover:underline">
              {account.name ?? 'Sin nombre'}
            </Link>
          </CardTitle>
          {account.guest ? <Badge variant="secondary">Sin cuenta (invitado)</Badge> : null}
          {account.staff ? <Badge variant="secondary">Personal</Badge> : null}
          {blocked ? <Badge variant="destructive">Bloqueada</Badge> : null}
          {account.status === 'deleted' ? <Badge variant="secondary">Borrada</Badge> : null}
        </div>
        <p className="text-sm text-muted-foreground">
          {[account.email, account.phone].filter(Boolean).join(' · ') || 'Sin correo ni teléfono'} ·
          creada el {formatDate(account.createdAt)} · {account.rides.total} pedidos de taxi o moto (
          {account.rides.unanswered} sin respuesta)
        </p>
        {blocked ? (
          <>
            <p className="text-sm">
              Bloqueada el {account.blockedAt ? formatDate(account.blockedAt) : '—'}:{' '}
              {account.blockedReason}
            </p>
            <ActionForm action={unblockAccount} hidden={{ userId: account.userId }}>
              <SubmitButton
                confirm="La persona vuelve a poder entrar y usar la plataforma."
                confirmTitle="¿Desbloquear la cuenta?"
                confirmLabel="Sí, desbloquear"
              >
                Desbloquear
              </SubmitButton>
            </ActionForm>
          </>
        ) : account.staff || account.status === 'deleted' ? null : (
          <ActionForm action={blockAccount} hidden={{ userId: account.userId }}>
            <label className="flex flex-col gap-1 text-sm">
              Motivo (queda en la auditoría)
              <Input
                name="reason"
                minLength={BLOCK_REASON_MIN}
                maxLength={BLOCK_REASON_MAX}
                required
              />
            </label>
            <SubmitButton
              confirm="La persona no podrá iniciar sesión ni usar la plataforma hasta que la desbloquees."
              confirmTitle="¿Bloquear esta cuenta?"
              confirmLabel="Sí, bloquear"
            >
              Bloquear cuenta
            </SubmitButton>
          </ActionForm>
        )}
      </CardContent>
    </Card>
  );
}
