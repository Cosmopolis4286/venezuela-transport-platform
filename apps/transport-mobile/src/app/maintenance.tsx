import {
  Badge,
  Banner,
  Body,
  Button,
  Card,
  Field,
  LoadError,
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
  MAINTENANCE_KINDS,
  type MaintenanceItem,
  type MaintenanceKind,
  type Locale,
  type MaintenanceOverview,
  INTL_LOCALES,
} from '@vtp/shared-types';
import { useState } from 'react';
import { RefreshControl } from 'react-native';
import { MESSAGES } from '@/i18n/messages';
import { useT } from '@/i18n/use-t';
import { useRefreshOnFocus } from '@/lib/use-refresh-on-focus';

const TONE = { ok: 'success', soon: 'warning', overdue: 'danger' } as const;

/** How far it is, in the words a driver uses. */
function whenText(item: MaintenanceItem, locale: Locale): string {
  const t = MESSAGES[locale].maintenance;
  const intl = INTL_LOCALES[locale];
  const parts: string[] = [];
  if (item.daysLeft !== null) {
    parts.push(
      item.daysLeft < 0
        ? t.daysAgo(-item.daysLeft)
        : item.daysLeft === 0
          ? t.today
          : t.daysLeft(item.daysLeft),
    );
  }
  if (item.kmLeft !== null) {
    parts.push(
      item.kmLeft < 0
        ? t.kmOver((-item.kmLeft).toLocaleString(intl))
        : t.kmLeft(item.kmLeft.toLocaleString(intl)),
    );
  } else if (item.dueKm !== null) {
    parts.push(t.dueAt(item.dueKm.toLocaleString(intl)));
  }
  return parts.join(' · ');
}

/** Maintenance reminders of the driver's car (ADR-075): by date and by kilometres. */
export default function Maintenance() {
  const { api } = useAuth();
  const { t, locale } = useT();
  const intl = INTL_LOCALES[locale];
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
      <PageTitle title={t.maintenance.title} />
      <Body muted>{t.maintenance.intro}</Body>
      {overview.error ? (
        <LoadError onRetry={overview.reload} loading={overview.loading}>
          {userMessage(overview.error)}
        </LoadError>
      ) : null}
      {error ? <Banner tone="error">{error}</Banner> : null}

      <Card>
        <Subheading>{t.maintenance.odometer}</Subheading>
        <Body>
          {overview.data?.odometerKm !== null && overview.data?.odometerKm !== undefined
            ? `${overview.data.odometerKm.toLocaleString(intl)} km`
            : t.maintenance.noOdometer}
        </Body>
        <Field
          label={t.maintenance.odometerField}
          value={odometer}
          onChangeText={setOdometer}
          keyboardType="number-pad"
        />
        <Button
          variant="secondary"
          title={t.maintenance.update}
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
          <Badge label={t.maintenance.status[item.status]} tone={TONE[item.status]} />
          <Body>{whenText(item, locale) || t.maintenance.noDates}</Body>
          <Body muted>
            {t.maintenance.lastDone(
              item.lastDoneOn,
              item.lastDoneKm !== null ? item.lastDoneKm.toLocaleString(intl) : null,
            )}
          </Body>
          <Button
            title={t.maintenance.done}
            loading={busy}
            onPress={() =>
              void run(() =>
                api.request(`/me/maintenance/${item.id}/done`, { method: 'POST', body: {} }),
              )
            }
          />
          <Button
            variant="link"
            title={t.maintenance.remove}
            onPress={() =>
              void run(() => api.request(`/me/maintenance/${item.id}`, { method: 'DELETE' }))
            }
          />
        </Card>
      ))}

      <Card>
        <Subheading>{t.maintenance.add}</Subheading>
        <Segmented
          label={t.maintenance.what}
          options={MAINTENANCE_KINDS.map((k) => ({ value: k, label: t.maintenanceKind[k] }))}
          value={kind}
          onChange={setKind}
        />
        {kind === 'other' ? (
          <Field label={t.maintenance.name} value={name} onChangeText={setName} maxLength={60} />
        ) : (
          <Body muted>
            {t.maintenance.weTell(
              defaults.everyDays ? t.maintenance.days(defaults.everyDays) : null,
              defaults.everyKm ? `${defaults.everyKm.toLocaleString(intl)} km` : null,
            )}
          </Body>
        )}
        <Field
          label={t.maintenance.everyDays}
          value={everyDays}
          onChangeText={setEveryDays}
          keyboardType="number-pad"
        />
        <Field
          label={t.maintenance.everyKm}
          value={everyKm}
          onChangeText={setEveryKm}
          keyboardType="number-pad"
        />
        <Body muted>{t.maintenance.markedToday}</Body>
        <Button
          title={t.maintenance.addButton}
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
