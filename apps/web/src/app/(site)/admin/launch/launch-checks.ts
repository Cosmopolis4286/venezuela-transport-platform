import type { LaunchCheck, LaunchCheckGroup } from '@vtp/shared-types';

/** The Spanish title, what is missing and where to fix it for each launch check. */
export interface LaunchCheckText {
  title: string;
  /** What to do when it is not ready. */
  fix: string;
  /** Admin page that fixes it, when there is one. */
  href?: string;
}

export const LAUNCH_GROUPS: { id: LaunchCheckGroup; title: string }[] = [
  { id: 'server', title: 'Servidor' },
  { id: 'network', title: 'Zona, paradas y tarifas' },
  { id: 'lines', title: 'Líneas, conductores y vehículos' },
  { id: 'money', title: 'Dinero y facturación' },
];

export const LAUNCH_TEXTS: Record<string, LaunchCheckText> = {
  mail: {
    title: 'Correo activado',
    fix: 'Sin correo no llegan los códigos de acceso ni los avisos del personal (incluido el SOS). Configura MAIL_DELIVERY=smtp y las credenciales SMTP.',
  },
  push: {
    title: 'Avisos push activados',
    fix: 'Sin push el conductor con la app cerrada no ve los pedidos cercanos. Configura PUSH_DELIVERY=expo y el proyecto de Expo.',
  },
  'alert-email': {
    title: 'Correo de alertas de errores',
    fix: 'Define ALERT_EMAIL para enterarte cuando la API falle.',
  },
  'support-whatsapp': {
    title: 'WhatsApp de soporte',
    fix: 'Define SUPPORT_WHATSAPP para que la web y las apps muestren el botón de soporte.',
  },
  'public-web-url': {
    title: 'Dirección pública de la web',
    fix: 'Define PUBLIC_WEB_URL: los enlaces de seguimiento y de la app salen de ahí.',
  },
  'payment-provider': {
    title: 'Pagos verificados a mano',
    fix: 'Usa PAYMENT_PROVIDER=manual: con el simulador nadie paga de verdad.',
  },
  'payout-provider': {
    title: 'Pagos a conductores manuales',
    fix: 'Usa PAYOUT_PROVIDER=manual hasta tener un proveedor real.',
  },
  'rate-limit-store': {
    title: 'Redis para los límites de peticiones',
    fix: 'Sin REDIS_URL los límites viven en memoria: deja una sola instancia de la API.',
  },
  'zone-active': {
    title: 'Zona activa',
    fix: 'Crea la zona del piloto (Casacoima – San Félix – Puerto Ordaz) y actívala.',
    href: '/admin/zones',
  },
  'zone-center': {
    title: 'Centro y radio de la zona',
    fix: 'Marca el centro y el radio para que «cerca de mí» y las paradas dentro de la zona funcionen.',
    href: '/admin/zones',
  },
  stops: {
    title: 'Paradas con ubicación',
    fix: 'Carga al menos dos paradas activas de la zona, con la ubicación tomada en el sitio exacto.',
    href: '/admin/stops',
  },
  fares: {
    title: 'Tarifas por tramo de taxi y moto',
    fix: 'Cada línea fija su tarifa por tramo en el portal (Tarifas por tramo).',
    href: '/admin/organizations',
  },
  'stops-without-zone': {
    title: 'Paradas sin zona',
    fix: 'Estas paradas activas no están en ninguna zona, así que no se pueden usar para taxi o moto por tramo (pedir El Triunfo – Tucupita falla con «las dos paradas deben estar en una zona»). Amplía el radio de la zona o crea una que las cubra y asígnalas. Si solo son paradas de autobús, ignóralo.',
    href: '/admin/stops?zone=none',
  },
  'official-fares': {
    title: 'Tarifa oficial',
    fix: 'Carga la tarifa oficial por tramo para compararla con lo que se cobra.',
    href: '/admin/official-fares',
  },
  lines: {
    title: 'Líneas de taxi o moto activas',
    fix: 'Aprueba al menos una línea de taxi o de mototaxi.',
    href: '/admin/organizations',
  },
  drivers: {
    title: 'Conductores en las líneas',
    fix: 'Invita y aprueba conductores en las líneas, o abre la línea de independientes.',
    href: '/admin/applications',
  },
  rcv: {
    title: 'Vehículos con póliza RCV vigente',
    fix: 'Sin póliza el vehículo no puede aceptar viajes. La lista debe quedar vacía antes de abrir.',
    href: '/admin/rcv',
  },
  'payment-accounts': {
    title: 'Cuentas de cobro de la plataforma',
    fix: 'Carga tus cuentas de pago móvil, banco o USDT: con ellas los conductores pagan su deuda de comisión.',
    href: '/admin/payments',
  },
  fiscal: {
    title: 'Datos fiscales',
    fix: 'Completa razón social, RIF y domicilio para poder facturar la tarifa por servicio.',
    href: '/admin/fiscal',
  },
  'bcv-rate': {
    title: 'Tasa BCV reciente',
    fix: 'No hay una tasa de los últimos días: revisa que el servidor llegue a www.bcv.org.ve o cárgala a mano.',
    href: '/admin/exchange-rates',
  },
  'independent-commission': {
    title: 'Comisión de independientes',
    fix: 'Hoy es 0 %. Decide cuánto cobrar; una subida solo rige 30 días después de anunciarla.',
    href: '/admin/independents',
  },
};

/** Counts for the summary line: how many checks are ready, in warning or blocking. */
export function summarize(checks: LaunchCheck[]) {
  const total = checks.length;
  const ok = checks.filter((check) => check.status === 'ok').length;
  const fail = checks.filter((check) => check.status === 'fail').length;
  return { total, ok, fail, warn: total - ok - fail };
}

/** What keeps a stretch from taking requests, in Spanish. */
export const STRETCH_PROBLEM_TEXTS: Record<string, string> = {
  zone_inactive: 'La zona no está activa: nadie puede pedirlo.',
  stop_inactive: 'Una de las paradas está desactivada.',
  no_line: 'Ninguna línea activa con conductores tiene tarifa para este tramo.',
  motorcycle_limit:
    'La zona no permite motos en este tramo (apagadas o tramo más largo que su límite): el pasajero no lo ve.',
  nobody_online: 'Hay línea y tarifa, pero ahora no hay conductores conectados.',
};
