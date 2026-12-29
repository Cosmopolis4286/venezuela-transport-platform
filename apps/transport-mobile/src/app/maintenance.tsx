import {
  Badge,
  Banner,
  Body,
  Button,
  Card,
  Field,
  PageTitle,
  Screen,
  Segmented,
  Subheading,
  useApi,
  useAuth,
  userMessage,
} from '@vtp/mobile-core';
import {
  MAINTENANCE_DEFAULTS,
  MAINTENANCE_KIND_LABELS,
  MAINTENANCE_KINDS,
  type MaintenanceItem,
  type MaintenanceKind,
  type MaintenanceOverview,
} from '@vtp/shared-types';
import { useState } from 'react';
import { RefreshControl } from 'react-native';
import { useRefreshOnFocus } from '@/lib/use-refresh-on-focus';

const TONE = { ok: 'success', soon: 'warning', overdue: 'danger' } as const;
const STATUS_LABEL = { ok: 'Al día', soon: 'Ya casi', overdue: 'Vencido' } as const;

/** How far it is, in the words a driver uses. */
function whenText(item: MaintenanceItem): string {
  const parts: string[] = [];
  if (item.daysLeft !== null) {
    parts.push(
      item.daysLeft < 0
        ? `pasó hace ${-item.daysLeft} días`
        : item.daysLeft === 0
          ? 'toca hoy'
          : `faltan ${item.daysLeft} días`,
    );
  }
  if (item.kmLeft !== null) {
    parts.push(
      item.kmLeft < 0
        ? `pasaste ${(-item.kmLeft).toLocaleString('es-VE')} km`
        : `faltan ${item.kmLeft.toLocaleString('es-VE')} km`,
    );
  } else if (item.dueKm !== null) {
    parts.push(`toca a los ${item.dueKm.toLocaleString('es-VE')} km (anota tu kilometraje)`);
  }
  return parts.join(' · ');
}

/** Maintenance reminders of the driver's car (ADR-075): by date and by kilometres. */
export default function Maintenance() {
  const { api } = useAuth();
  const overview = useApi<MaintenanceOverview>('/me/maintenance');
  const { reload } = overview;
  useRefreshOnFocus(reload);
  const [odometer, setOdometer] = useState('');
  const [kind, setKind] = useState<MaintenanceKind>('oil');
  const [name, setName] = useState('');
  const [everyDays, setEveryDays] = useState('');
  const [everyKm, setEveryKm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async (action: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await action();
      await reload();
    } catch (e) {
      setError(userMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const whole = (value: string) => (/^\d{1,7}$/.test(value.trim()) ? Number(value) : undefined);
  const defaults = MAINTENANCE_DEFAULTS[kind];
  const custom = whole(everyDays) !== undefined || whole(everyKm) !== undefined;
  const canAdd = kind !== 'other' ? true : name.trim().length > 0 && custom;

  return (
    <Screen refreshControl={<RefreshControl refreshing={overview.loading} onRefresh={reload} />}>
      <PageTitle title="Mi carro" />
      <Body muted>
        Anota cuándo hiciste cada cosa y te avisamos antes de que toque. Un carro parado no gana.
        Solo tú lo ves.
      </Body>
      {overview.error ? <Banner tone="error">{userMessage(overview.error)}</Banner> : null}
      {error ? <Banner tone="error">{error}</Banner> : null}

      <Card>
        <Subheading>Mi kilometraje</Subheading>
        <Body>
          {overview.data?.odometerKm !== null && overview.data?.odometerKm !== undefined
            ? `${overview.data.odometerKm.toLocaleString('es-VE')} km`
            : 'Todavía no lo has anotado.'}
        </Body>
        <Field
          label="Kilometraje del tablero"
          value={odometer}
          onChangeText={setOdometer}
          keyboardType="number-pad"
        />
        <Button
          variant="secondary"
          title="Actualizar"
          loading={busy}
          disabled={whole(odometer) === undefined}
          onPress={() =>
            void run(async () => {
              await api.request('/me/odometer', { method: 'PUT', body: { km: whole(odometer) } });
              setOdometer('');
            })
          }
        />
      </Card>

      {(overview.data?.items ?? []).map((item) => (
        <Card key={item.id}>
          <Subheading>{item.name}</Subheading>
          <Badge label={STATUS_LABEL[item.status]} tone={TONE[item.status]} />
          <Body>{whenText(item) || 'Sin fecha ni kilometraje de control.'}</Body>
          <Body muted>
            Última vez: {item.lastDoneOn}
            {item.lastDoneKm !== null ? ` · ${item.lastDoneKm.toLocaleString('es-VE')} km` : ''}
          </Body>
          <Button
            title="Ya lo hice"
            loading={busy}
            onPress={() =>
              void run(() =>
                api.request(`/me/maintenance/${item.id}/done`, { method: 'POST', body: {} }),
              )
            }
          />
          <Button
            variant="link"
            title="Quitar"
            onPress={() =>
              void run(() => api.request(`/me/maintenance/${item.id}`, { method: 'DELETE' }))
            }
          />
        </Card>
      ))}

      <Card>
        <Subheading>Agregar un aviso</Subheading>
        <Segmented
          label="Qué es"
          options={MAINTENANCE_KINDS.map((k) => ({ value: k, label: MAINTENANCE_KIND_LABELS[k] }))}
          value={kind}
          onChange={setKind}
        />
        {kind === 'other' ? (
          <Field label="Nombre" value={name} onChangeText={setName} maxLength={60} />
        ) : (
          <Body muted>
            Te avisamos cada{' '}
            {[
              defaults.everyDays ? `${defaults.everyDays} días` : null,
              defaults.everyKm ? `${defaults.everyKm.toLocaleString('es-VE')} km` : null,
            ]
              .filter(Boolean)
              .join(' o ')}
            . Puedes cambiarlo abajo.
          </Body>
        )}
        <Field
          label="Cada cuántos días (opcional)"
          value={everyDays}
          onChangeText={setEveryDays}
          keyboardType="number-pad"
        />
        <Field
          label="Cada cuántos km (opcional)"
          value={everyKm}
          onChangeText={setEveryKm}
          keyboardType="number-pad"
        />
        <Body muted>Lo marcamos como hecho hoy; si fue antes, tócalo luego en «Ya lo hice».</Body>
        <Button
          title="Agregar"
          loading={busy}
          disabled={!canAdd}
          onPress={() =>
            void run(async () => {
              await api.request('/me/maintenance', {
                method: 'POST',
                body: {
                  kind,
                  ...(kind === 'other' || name.trim() ? { name: name.trim() } : {}),
                  ...(whole(everyDays) !== undefined ? { everyDays: whole(everyDays) } : {}),
                  ...(whole(everyKm) !== undefined ? { everyKm: whole(everyKm) } : {}),
                },
              });
              setName('');
              setEveryDays('');
              setEveryKm('');
            })
          }
        />
      </Card>
    </Screen>
  );
}
