/**
 * Change history of settings that only keep their current value (ADR-097): who changed which rate,
 * receiving account, official fare or zone setting, from what to what, and when. Append-only.
 */
export const CHANGE_ENTITIES = [
  'exchange_rate',
  'platform_exchange_rate',
  'payment_account',
  'official_fare',
  'bcv_rate',
  'zone',
  'payment_method_rule',
  'referral_program',
  'site_content',
  'tourism_item',
  'destination_profile',
] as const;
export type ChangeEntity = (typeof CHANGE_ENTITIES)[number];

export const CHANGE_ENTITY_LABELS: Record<ChangeEntity, string> = {
  exchange_rate: 'Tasa de un operador',
  platform_exchange_rate: 'Tasa de la plataforma',
  payment_account: 'Cuenta para cobrar',
  official_fare: 'Tarifa oficial',
  bcv_rate: 'Tasa del BCV',
  zone: 'Zona',
  payment_method_rule: 'Método de pago permitido',
  referral_program: 'Programa de referidos',
  site_content: 'Página de inicio y menú',
  tourism_item: 'Turismo',
  destination_profile: 'Destinos',
};

export interface ChangeRecord {
  id: string;
  entity: ChangeEntity;
  /** What changed within the entity: a currency, a payment method, a date, a setting name. */
  key: string;
  /** Readable name when the key is an id (a stretch, a zone). */
  label: string | null;
  organization: { id: string; name: string } | null;
  /** Null: it did not exist before. */
  from: unknown;
  /** Null: it was removed. */
  to: unknown;
  /** Null when a job made the change (the BCV rate fetch). */
  changedBy: { id: string; name: string } | null;
  createdAt: string;
}

/** `GET /admin/change-history?entity=&organizationId=&before=&limit=` (newest first). */
export interface ChangeHistoryQuery {
  entity?: ChangeEntity;
  organizationId?: string;
  before?: string;
  limit?: number;
}
