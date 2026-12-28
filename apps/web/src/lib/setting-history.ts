import {
  earlyRideFeePercent,
  RIDE_EARLY_FEE_MINUTES,
  type RefundTier,
  type SettingChange,
  type SettingKey,
} from '@vtp/shared-types';

export const SETTING_LABELS: Record<SettingKey, string> = {
  commission_rate: 'Cargo por servicio',
  refund_tiers: 'Reembolso entre ciudades',
  suburban_refund_tiers: 'Reembolso suburbano',
  ride_cancellation: 'Cancelación de taxis y motos',
  independent_commission: 'Comisión de independientes',
  payment_collection: 'Quién cobra al pasajero',
  accepts_trip_packs: 'Acepta paquetes de viajes',
};

const percent = (value: unknown) => `${String(value).replace('.', ',')} %`;

function hours(h: number): string {
  if (h === 0) return 'la salida';
  if (h < 1) return `${Math.round(h * 60)} min antes`;
  return `${h} h antes`;
}

/**
 * A stored value as a short Spanish text. `null` is "nothing": for an operator that means it uses
 * the platform's value; the page says so next to it.
 */
export function describeSettingValue(key: SettingKey, value: unknown): string {
  if (value === null || value === undefined) return '—';
  switch (key) {
    case 'commission_rate':
    case 'independent_commission':
      return percent(value);
    case 'refund_tiers':
    case 'suburban_refund_tiers':
      return (value as RefundTier[])
        .map((t) => `${t.percent} % hasta ${hours(t.hoursBefore)}`)
        .concat('después, nada')
        .join(' · ');
    case 'ride_cancellation': {
      const v = value as { freeMinutes: number; feePercent: number };
      return `${v.freeMinutes} min gratis, luego ${earlyRideFeePercent(v.feePercent)} % (${RIDE_EARLY_FEE_MINUTES} min) y ${v.feePercent} %`;
    }
    case 'payment_collection':
      return value === 'operator' ? 'La empresa' : 'La plataforma';
    case 'accepts_trip_packs':
      return value === true ? 'Sí' : 'No';
  }
}

/** "El operador pasó a usar el valor de la plataforma" when an override was removed. */
export function describeChange(change: SettingChange): { from: string; to: string } {
  const own = change.scope === 'organization';
  const nothing = own ? 'valor de la plataforma' : '—';
  const text = (v: unknown) =>
    v === null || v === undefined ? nothing : describeSettingValue(change.key, v);
  return { from: text(change.from), to: text(change.to) };
}
