import type { RefundTier, ScheduledSetting } from '@vtp/shared-types';
import { ActionForm, SubmitButton } from '@/components/portal/action-form';
import { RefundTierFields } from '@/components/portal/refund-policy';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Field } from '@/components/ui/label';
import { formatDateTime } from '@/lib/labels';
import { describeSettingValue, SETTING_LABELS } from '@/lib/setting-history';
import { cancelScheduledSetting, scheduleSettings } from './actions';

/** Changes waiting for their date, with what applies now beside what will (ADR-068). */
export function ScheduledList({ items }: { items: ScheduledSetting[] }) {
  if (items.length === 0) {
    return <p className="text-sm text-muted-foreground">No hay cambios programados.</p>;
  }
  return (
    <ul className="flex flex-col divide-y">
      {items.map((item) => (
        <li key={item.id} className="flex flex-col gap-1 py-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-medium">{SETTING_LABELS[item.key]}</span>
            <Badge variant="secondary">
              {item.organization ? item.organization.name : 'Política general'}
            </Badge>
          </div>
          <p className="text-sm">
            Hoy: {describeSettingValue(item.key, item.current)} →{' '}
            <span className="font-medium">
              {item.value === null
                ? 'valor de la plataforma'
                : describeSettingValue(item.key, item.value)}
            </span>{' '}
            desde el {formatDateTime(item.effectiveFrom)}
          </p>
          <p className="text-sm text-muted-foreground">
            Programado por {item.createdBy?.name || 'el sistema'} el{' '}
            {formatDateTime(item.createdAt)}
            {item.reason ? ` · «${item.reason}»` : ''}
          </p>
          <ActionForm action={cancelScheduledSetting} hidden={{ id: item.id }}>
            <SubmitButton
              confirm="El cambio programado no llegará a aplicarse."
              confirmTitle="¿Cancelar este cambio?"
              confirmLabel="Sí, cancelar el cambio"
              size="sm"
              variant="outline"
            >
              Cancelar este cambio
            </SubmitButton>
          </ActionForm>
        </li>
      ))}
    </ul>
  );
}

/** Schedule a commission and/or refund tiers (an operator's own with `organizationId`). */
export function ScheduleForm({
  organizationId,
  tiers,
  suburbanTiers,
}: {
  organizationId?: string;
  tiers: readonly RefundTier[];
  suburbanTiers?: readonly RefundTier[];
}) {
  const id = organizationId ?? 'platform';
  return (
    <ActionForm
      action={scheduleSettings}
      hidden={organizationId ? { organizationId } : undefined}
      resetOnSuccess
    >
      <p className="text-sm font-medium">Programar un cambio</p>
      <div className="flex flex-wrap items-end gap-3">
        <Field label="Rige desde (hora de Venezuela)" htmlFor={`from-${id}`}>
          <Input id={`from-${id}`} name="effectiveFrom" type="datetime-local" required />
        </Field>
        <Field
          label="Nueva comisión (%)"
          htmlFor={`rate-${id}`}
          hint="Déjala vacía para no cambiarla"
        >
          <Input id={`rate-${id}`} name="commissionRate" inputMode="decimal" className="w-32" />
        </Field>
      </div>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="scheduleTiers" />
        Programar estos tramos de reembolso entre ciudades
      </label>
      <RefundTierFields tiers={tiers} />
      {suburbanTiers ? (
        <>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="scheduleSuburban" />
            Programar estos tramos de reembolso suburbano
          </label>
          <RefundTierFields tiers={suburbanTiers} prefix="suburban" />
        </>
      ) : null}
      <Field label="Motivo (opcional)" htmlFor={`why-${id}`} hint="Queda en el historial">
        <Input
          id={`why-${id}`}
          name="reason"
          minLength={3}
          maxLength={300}
          className="w-full max-w-md"
        />
      </Field>
      <div>
        <SubmitButton variant="outline">Programar cambio</SubmitButton>
      </div>
    </ActionForm>
  );
}
