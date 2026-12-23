import {
  NOTIFICATION_CATEGORY_APPS,
  type NotificationCategory,
  type NotificationPreference,
  type PushApp,
} from '@vtp/shared-types';
import { Suspense } from 'react';
import { CrumbLabel } from '@/components/layout/crumb';
import { NoticeSwitch } from '@/components/portal/notice-switch';
import { Card, CardContent, CardDescription, CardTitle } from '@/components/ui/card';
import { apiFetch } from '@/lib/server/api';
import { portalKind } from '@/lib/server/portal-access';
import { LoadingBlock } from '@/components/ui/loading-block';

const GROUPS: Record<NotificationCategory, { title: string; hint: string }> = {
  bookings: {
    title: 'Mis reservas y pagos',
    hint: 'Pago confirmado, cambios, retrasos y reembolsos.',
  },
  reminders: {
    title: 'Recordatorios',
    hint: 'Aviso antes de tu viaje y de que venzan tus paquetes.',
  },
  taxi: { title: 'Taxis y motos', hint: 'Cuando aceptan, llegan o cancelan tu carrera.' },
  rewards: { title: 'Premios y novedades', hint: 'Beneficios y noticias de VTP.' },
  work: { title: 'Trabajo y viajes asignados', hint: 'Viajes y carreras que te asignan.' },
  money: { title: 'Pagos y deudas', hint: 'Tus ganancias, pagos semanales y deudas.' },
  documents: { title: 'Documentos', hint: 'Vencimientos y revisiones de tus documentos.' },
  quality: { title: 'Calidad y nivel', hint: 'Tu calificación y nivel como conductor.' },
};

export default function NotificationsPage() {
  return (
    <Suspense fallback={<LoadingBlock />}>
      <CrumbLabel label="Avisos" />
      <Notices />
    </Suspense>
  );
}

async function Notices() {
  const kind = await portalKind();
  const apps: { app: PushApp; title: string }[] = [
    { app: 'passenger', title: 'Como pasajero' },
    ...(kind === 'passenger'
      ? []
      : [{ app: 'transport' as const, title: 'Como conductor u operador' }]),
  ];
  const lists = await Promise.all(
    apps.map((entry) =>
      apiFetch<NotificationPreference[]>(`/me/notification-preferences?app=${entry.app}`),
    ),
  );
  return (
    <>
      <Card>
        <CardContent className="flex flex-col gap-1 p-6">
          <CardTitle>Elige qué avisos quieres recibir</CardTitle>
          <CardDescription>
            Los avisos de seguridad y del estado de tu cuenta llegan siempre. El interruptor
            «Teléfono» aplica a las notificaciones de la app y de Telegram.
          </CardDescription>
        </CardContent>
      </Card>
      {apps.map((entry, index) => {
        const rows = (lists[index] ?? []).filter(
          (pref) => NOTIFICATION_CATEGORY_APPS[pref.category] === entry.app,
        );
        return (
          <Card key={entry.app}>
            <CardContent className="flex flex-col gap-4 p-6">
              <CardTitle>{entry.title}</CardTitle>
              <div className="hidden grid-cols-[1fr_auto_auto] gap-x-6 text-xs text-muted-foreground sm:grid">
                <span />
                <span className="w-11 text-center">Teléfono</span>
                <span className="w-11 text-center">Correo</span>
              </div>
              <ul className="flex flex-col divide-y">
                {rows.map((pref) => (
                  <li
                    key={pref.category}
                    className="grid grid-cols-[1fr_auto_auto] items-center gap-x-6 py-3 first:pt-0 last:pb-0"
                  >
                    <div className="flex flex-col gap-0.5">
                      <span className="text-sm font-medium">{GROUPS[pref.category].title}</span>
                      <span className="text-xs text-muted-foreground">
                        {GROUPS[pref.category].hint}
                      </span>
                    </div>
                    <NoticeSwitch
                      category={pref.category}
                      channel="push"
                      initial={pref.push}
                      label={`${GROUPS[pref.category].title}: teléfono`}
                    />
                    <NoticeSwitch
                      category={pref.category}
                      channel="email"
                      initial={pref.email}
                      label={`${GROUPS[pref.category].title}: correo`}
                    />
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        );
      })}
    </>
  );
}
