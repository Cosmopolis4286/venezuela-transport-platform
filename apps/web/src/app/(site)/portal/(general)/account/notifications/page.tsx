import {
  NOTIFICATION_CATEGORY_APPS,
  type NotificationCategory,
  type QuietHoursResponse,
  type NotificationPreference,
  type PushApp,
} from '@vtp/shared-types';
import { Bell, MoonStar } from 'lucide-react';
import { Suspense } from 'react';
import { CrumbLabel } from '@/components/layout/crumb';
import { AccountHero } from '@/components/portal/account-hero';
import { ActionForm, SubmitButton } from '@/components/portal/action-form';
import { NoticeSwitch } from '@/components/portal/notice-switch';
import { Card, CardContent, CardDescription, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { apiFetch } from '@/lib/server/api';
import { portalKind } from '@/lib/server/portal-access';
import { LoadingBlock } from '@/components/ui/loading-block';
import { clearQuietHours, saveQuietHours } from '../actions';

const clock = (minute: number) =>
  `${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`;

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
  const [lists, quiet] = await Promise.all([
    Promise.all(
      apps.map((entry) =>
        apiFetch<NotificationPreference[]>(`/me/notification-preferences?app=${entry.app}`),
      ),
    ),
    apiFetch<QuietHoursResponse>('/me/quiet-hours'),
  ]);
  const all = lists.flat().filter((pref) => NOTIFICATION_CATEGORY_APPS[pref.category]);
  const phoneOn = all.filter((pref) => pref.push).length;
  const emailOn = all.filter((pref) => pref.email).length;
  return (
    <>
      <AccountHero
        icon={Bell}
        title="Tus avisos"
        description="Elige qué te avisamos y por dónde. Los avisos de seguridad y del estado de tu cuenta llegan siempre."
        status={
          phoneOn + emailOn === 0
            ? { label: 'Todo silenciado', tone: 'warning' }
            : { label: 'Avisos activos', tone: 'success' }
        }
      >
        <p className="text-sm text-muted-foreground">
          En el teléfono recibes {phoneOn} de {all.length} grupos de avisos y por correo {emailOn}{' '}
          de {all.length}. El interruptor «Teléfono» aplica a las notificaciones de la app y de
          Telegram.
        </p>
      </AccountHero>
      <Card id="silencio" className="scroll-mt-20">
        <CardContent className="flex flex-col gap-4 p-6">
          <div className="flex flex-col gap-1">
            <CardTitle className="flex items-center gap-2">
              <MoonStar className="h-5 w-5 text-muted-foreground" aria-hidden /> Horas de silencio
            </CardTitle>
            <CardDescription>
              En ese horario (hora de Venezuela) el teléfono recibe los avisos sin sonido, para que
              no te despierten. Siguen en la bandeja. Los avisos de seguridad siempre suenan.
            </CardDescription>
          </div>
          <ActionForm action={saveQuietHours}>
            <div className="flex flex-wrap items-end gap-3">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="quiet-from">Desde</Label>
                <Input
                  id="quiet-from"
                  name="from"
                  type="time"
                  required
                  defaultValue={clock(quiet?.startMinute ?? 22 * 60)}
                  className="w-32"
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="quiet-to">Hasta</Label>
                <Input
                  id="quiet-to"
                  name="to"
                  type="time"
                  required
                  defaultValue={clock(quiet?.endMinute ?? 6 * 60)}
                  className="w-32"
                />
              </div>
              <SubmitButton>{quiet ? 'Guardar' : 'Activar'}</SubmitButton>
            </div>
          </ActionForm>
          {quiet ? (
            <ActionForm action={clearQuietHours}>
              <SubmitButton variant="ghost" size="sm">
                Quitar las horas de silencio
              </SubmitButton>
            </ActionForm>
          ) : null}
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
