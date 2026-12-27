import type { AdminQueueKey } from '@vtp/shared-types';

/** How each queue of the staff home is named and where its work is done. */
export const ADMIN_QUEUE_INFO: Record<
  AdminQueueKey,
  { label: string; hint: string; href: string; sidebar?: string }
> = {
  safety: {
    label: 'Emergencias abiertas',
    hint: 'Alertas de seguridad en viajes a pedido',
    href: '/admin/safety',
    sidebar: '/admin/safety',
  },
  refunds: {
    label: 'Reembolsos',
    hint: 'Dinero que hay que devolver',
    href: '/admin/refunds',
    sidebar: '/admin/refunds',
  },
  applications: {
    label: 'Solicitudes KYC',
    hint: 'Conductores y personal por aprobar',
    href: '/admin#kyc',
  },
  organizations: {
    label: 'Organizaciones',
    hint: 'Empresas y líneas por revisar',
    href: '/admin#organizaciones',
  },
  renewals: {
    label: 'Documentos renovados',
    hint: 'Licencias, certificados y pólizas nuevas',
    href: '/admin#renovaciones',
  },
  photos: {
    label: 'Fotos de conductores',
    hint: 'Fotos de perfil por aprobar',
    href: '/admin#fotos',
  },
  problem_reports: {
    label: 'Incidencias de pasajeros',
    hint: 'Reportes de viaje sin resolver',
    href: '/admin/problem-reports',
    sidebar: '/admin/problem-reports',
  },
  support: {
    label: 'Soporte',
    hint: 'Solicitudes esperando respuesta',
    href: '/admin/support',
    sidebar: '/admin/support',
  },
  road_reports: {
    label: 'Estado de las vías',
    hint: 'Reportes por verificar',
    href: '/admin/road-reports',
    sidebar: '/admin/road-reports',
  },
  stop_proposals: {
    label: 'Localidades propuestas',
    hint: 'Lugares nuevos por revisar',
    href: '/admin/stop-proposals',
    sidebar: '/admin/stop-proposals',
  },
};

const HOUR = 3_600_000;

/** "12 min", "3 h", "2 días": how long the oldest item of a queue has waited. */
export function waitLabel(oldestAt: string, now: number): string {
  const hours = Math.max(0, (now - Date.parse(oldestAt)) / HOUR);
  if (hours < 1) {
    const minutes = Math.floor(hours * 60);
    return minutes < 1 ? 'menos de 1 min' : `${minutes} min`;
  }
  if (hours < 24) return `${Math.floor(hours)} h`;
  const days = Math.floor(hours / 24);
  return `${days} ${days === 1 ? 'día' : 'días'}`;
}

/** "+12 %" / "−5 %" / "igual que ayer"; null when yesterday had nothing to compare with. */
export function deltaLabel(today: number, yesterday: number): string | null {
  if (yesterday === 0) return today === 0 ? null : 'ayer, a esta hora: 0';
  const change = Math.round(((today - yesterday) / yesterday) * 100);
  if (change === 0) return 'igual que ayer a esta hora';
  return `${change > 0 ? '+' : '−'}${Math.abs(change)} % frente a ayer a esta hora`;
}
