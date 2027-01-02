import {
  Badge,
  Banner,
  Body,
  Button,
  Card,
  devicePreference,
  Field,
  ListGroup,
  ListItem,
  LoadError,
  PageTitle,
  Row,
  Screen,
  Segmented,
  Subheading,
  useApi,
  useAuth,
  useToast,
  userMessage,
} from '@vtp/mobile-core';
import {
  INTL_LOCALES,
  MODES_WITH_ODOMETER,
  suggestedInterval,
  todayInVenezuela,
  type Locale,
  type MaintenanceItem,
  type MaintenanceKind,
  type MaintenanceOverview,
  type TransportMode,
} from '@vtp/shared-types';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, RefreshControl } from 'react-native';
import { MESSAGES } from '@/i18n/messages';
import { useT } from '@/i18n/use-t';
import { useRefreshOnFocus } from '@/lib/use-refresh-on-focus';
import {
  careSummary,
  doneDate,
  guessVehicleMode,
  intervalChange,
  isVehicleMode,
  missingKinds,
  wholeNumber,
  type DoneWhen,
} from '@/lib/vehicle-care';

const TONE = { ok: 'success', soon: 'warning', overdue: 'danger' } as const;
const MODES: TransportMode[] = ['car', 'motorcycle', 'boat', 'bus'];
/** The kind of vehicle is a choice of this phone: it only decides which reminders to suggest. */
const vehiclePreference = devicePreference('vtp.vehicleMode');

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

type Run = (action: () => Promise<unknown>, success?: string) => Promise<boolean>;
type Panel = 'more' | 'earlier' | 'change' | null;

/** One reminder: its state, «I did it», and the less frequent actions behind «More options». */
function ReminderCard({
  item,
  busy,
  showKm,
  run,
}: {
  item: MaintenanceItem;
  busy: boolean;
  showKm: boolean;
  run: Run;
}) {
  const { api } = useAuth();
  const { t, locale } = useT();
  const intl = INTL_LOCALES[locale];
  const [panel, setPanel] = useState<Panel>(null);
  const [when, setWhen] = useState<Exclude<DoneWhen, 'today'>>('yesterday');
  const [doneKm, setDoneKm] = useState('');
  const [days, setDays] = useState(item.everyDays ? String(item.everyDays) : '');
  const [km, setKm] = useState(item.everyKm ? String(item.everyKm) : '');
  const [problem, setProblem] = useState<string | null>(null);
  const toggle = (next: Exclude<Panel, null>) => {
    setProblem(null);
    setPanel(panel === next ? null : next);
  };
  const markDone = (on: DoneWhen, reading?: number) =>
    run(
      () =>
        api.request(`/me/maintenance/${item.id}/done`, {
          method: 'POST',
          body: {
            ...(on !== 'today' ? { doneOn: doneDate(todayInVenezuela(), on) } : {}),
            ...(reading !== undefined ? { km: reading } : {}),
          },
        }),
      t.maintenance.doneSaved(item.name),
    );
  const saveChange = async () => {
    const change = intervalChange(days, km);
    if (!change) {
      setProblem(t.maintenance.needOne);
      return;
    }
    if (
      await run(
        () => api.request(`/me/maintenance/${item.id}`, { method: 'PATCH', body: change }),
        t.maintenance.changeSaved,
      )
    ) {
      setPanel(null);
    }
  };
  const confirmRemove = () =>
    Alert.alert(t.maintenance.removeTitle(item.name), t.maintenance.removeBody, [
      { text: t.maintenance.back, style: 'cancel' },
      {
        text: t.maintenance.removeConfirm,
        style: 'destructive',
        onPress: () =>
          void run(
            () => api.request(`/me/maintenance/${item.id}`, { method: 'DELETE' }),
            t.maintenance.removed,
          ),
      },
    ]);
  return (
    <Card>
      <Row>
        <Subheading>{item.name}</Subheading>
        <Badge label={t.maintenance.status[item.status]} tone={TONE[item.status]} />
      </Row>
      <Body>{whenText(item, locale) || t.maintenance.noDates}</Body>
      <Body muted>
        {t.maintenance.lastDone(
          item.lastDoneOn,
          item.lastDoneKm !== null ? item.lastDoneKm.toLocaleString(intl) : null,
        )}
      </Body>
      <Button
        title={t.maintenance.done}
        accessibilityLabel={t.maintenance.doneFor(item.name)}
        loading={busy}
        onPress={() => void markDone('today')}
      />
      <Button
        variant="link"
        title={t.maintenance.more}
        accessibilityLabel={t.maintenance.moreFor(item.name)}
        icon={panel === null ? 'chevron-down' : 'chevron-up'}
        onPress={() => setPanel(panel === null ? 'more' : null)}
      />
      {panel === 'more' ? (
        <ListGroup>
          <ListItem
            icon="calendar-outline"
            title={t.maintenance.earlier}
            onPress={() => toggle('earlier')}
          />
          <ListItem
            icon="options-outline"
            title={t.maintenance.change}
            onPress={() => toggle('change')}
          />
          <ListItem
            icon="trash-outline"
            tone="danger"
            title={t.maintenance.remove}
            onPress={confirmRemove}
          />
        </ListGroup>
      ) : null}
      {panel === 'earlier' ? (
        <>
          <Segmented
            label={t.maintenance.earlierWhen}
            options={(['yesterday', 'week', 'month'] as const).map((value) => ({
              value,
              label: t.maintenance.when[value],
            }))}
            value={when}
            onChange={setWhen}
          />
          {showKm ? (
            <Field
              label={t.maintenance.earlierKm}
              value={doneKm}
              onChangeText={setDoneKm}
              keyboardType="number-pad"
            />
          ) : null}
          <Button
            title={t.maintenance.save}
            loading={busy}
            onPress={() =>
              void markDone(when, showKm ? wholeNumber(doneKm) : undefined).then(
                (ok) => ok && setPanel(null),
              )
            }
          />
        </>
      ) : null}
      {panel === 'change' ? (
        <>
          <Body muted>{t.maintenance.changeHint}</Body>
          <Field
            label={t.maintenance.everyDays}
            value={days}
            onChangeText={setDays}
            keyboardType="number-pad"
          />
          {showKm ? (
            <Field
              label={t.maintenance.everyKm}
              value={km}
              onChangeText={setKm}
              keyboardType="number-pad"
            />
          ) : null}
          {problem ? <Banner tone="error">{problem}</Banner> : null}
          <Button title={t.maintenance.save} loading={busy} onPress={() => void saveChange()} />
        </>
      ) : null}
    </Card>
  );
}

/**
 * «Mi vehículo»: maintenance reminders of the driver's car, motorbike, boat or bus (ADR-075,
 * ADR-399): by date and by kilometres. What to suggest depends on the kind of vehicle.
 */
export default function Maintenance() {
  const { api } = useAuth();
  const { t, locale } = useT();
  const router = useRouter();
  const toast = useToast();
  const intl = INTL_LOCALES[locale];
  const overview = useApi<MaintenanceOverview>('/me/maintenance');
  const { reload } = overview;
  useRefreshOnFocus(reload);
  const items = overview.data?.items ?? [];
  const [chosen, setChosen] = useState<TransportMode | null>(null);
  const [odometer, setOdometer] = useState('');
  const [other, setOther] = useState(false);
  const [name, setName] = useState('');
  const [everyDays, setEveryDays] = useState('');
  const [everyKm, setEveryKm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void vehiclePreference.load().then((saved) => {
      if (isVehicleMode(saved)) setChosen(saved);
    });
  }, []);
  const mode = chosen ?? guessVehicleMode(items);
  const hasOdometer = MODES_WITH_ODOMETER.includes(mode);
  const summary = careSummary(items);
  const suggestions = missingKinds(items, mode);
  const pickMode = (next: TransportMode) => {
    setChosen(next);
    void vehiclePreference.save(next);
  };

  /** Runs one change, reloads, and says so. Returns whether it worked. */
  const run: Run = async (action, success) => {
    setBusy(true);
    setError(null);
    try {
      await action();
      await reload();
      if (success) toast.show(success, 'success');
      return true;
    } catch (e) {
      setError(userMessage(e));
      return false;
    } finally {
      setBusy(false);
    }
  };

  const addKind = (kind: MaintenanceKind) => {
    const interval = suggestedInterval(kind, mode);
    const label = t.maintenanceKind[kind];
    return run(
      () =>
        api.request('/me/maintenance', {
          method: 'POST',
          body: {
            kind,
            ...(interval.everyDays ? { everyDays: interval.everyDays } : {}),
            ...(interval.everyKm ? { everyKm: interval.everyKm } : {}),
          },
        }),
      t.maintenance.added(label),
    );
  };
  const everyText = (kind: MaintenanceKind) => {
    const { everyDays: d, everyKm: k } = suggestedInterval(kind, mode);
    return t.maintenance.every(
      d ? t.maintenance.days(d) : null,
      k ? `${k.toLocaleString(intl)} km` : null,
    );
  };
  const customInterval = wholeNumber(everyDays) !== undefined || wholeNumber(everyKm) !== undefined;
  const canAddOther = name.trim().length > 0 && customInterval;

  return (
    <Screen refreshControl={<RefreshControl refreshing={overview.loading} onRefresh={reload} />}>
      <PageTitle title={t.maintenance.title} subtitle={t.maintenance.intro} />
      {overview.error ? (
        <LoadError onRetry={overview.reload} loading={overview.loading}>
          {userMessage(overview.error)}
        </LoadError>
      ) : null}
      {error ? <Banner tone="error">{error}</Banner> : null}

      {summary.overdue > 0 ? (
        <Banner tone="error">
          {[
            t.maintenance.overdueCount(summary.overdue),
            summary.soon > 0 ? t.maintenance.soonCount(summary.soon) : null,
          ]
            .filter(Boolean)
            .join(' · ')}
        </Banner>
      ) : summary.soon > 0 ? (
        <Banner tone="warning">{t.maintenance.soonCount(summary.soon)}</Banner>
      ) : summary.total > 0 ? (
        <Banner tone="success">{t.maintenance.allGood}</Banner>
      ) : null}

      <Segmented
        label={t.maintenance.vehicle}
        options={MODES.map((value) => ({ value, label: t.maintenance.vehicleMode[value] }))}
        value={mode}
        onChange={pickMode}
      />

      {hasOdometer ? (
        <Card>
          <Subheading>{t.maintenance.odometer}</Subheading>
          <Body>
            {overview.data?.odometerKm !== null && overview.data?.odometerKm !== undefined
              ? `${overview.data.odometerKm.toLocaleString(intl)} km`
              : t.maintenance.noOdometer}
          </Body>
          <Body muted>{t.maintenance.odometerHint}</Body>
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
            disabled={wholeNumber(odometer) === undefined}
            onPress={() =>
              void run(async () => {
                await api.request('/me/odometer', {
                  method: 'PUT',
                  body: { km: wholeNumber(odometer) },
                });
                setOdometer('');
              }, t.maintenance.odometerSaved)
            }
          />
        </Card>
      ) : (
        <Body muted>{t.maintenance.noOdometerBoat}</Body>
      )}

      {items.map((item) => (
        <ReminderCard key={item.id} item={item} busy={busy} showKm={hasOdometer} run={run} />
      ))}
      {!overview.loading && !overview.error && items.length === 0 ? (
        <Body muted>{t.maintenance.empty}</Body>
      ) : null}

      <Card>
        <Subheading>{t.maintenance.add}</Subheading>
        <Body muted>{t.maintenance.addIntro}</Body>
        {suggestions.length > 0 ? (
          <ListGroup>
            {suggestions.map((kind) => (
              <ListItem
                key={kind}
                icon="add-circle-outline"
                title={t.maintenanceKind[kind]}
                subtitle={everyText(kind)}
                onPress={() => void addKind(kind)}
              />
            ))}
          </ListGroup>
        ) : (
          <Body muted>{t.maintenance.allAdded}</Body>
        )}
        <ListGroup>
          <ListItem
            icon={other ? 'chevron-up' : 'create-outline'}
            title={t.maintenance.otherTitle}
            onPress={() => setOther(!other)}
          />
        </ListGroup>
        {other ? (
          <>
            <Body muted>{t.maintenance.otherHint}</Body>
            <Field label={t.maintenance.name} value={name} onChangeText={setName} maxLength={60} />
            <Field
              label={t.maintenance.everyDays}
              value={everyDays}
              onChangeText={setEveryDays}
              keyboardType="number-pad"
            />
            {hasOdometer ? (
              <Field
                label={t.maintenance.everyKm}
                value={everyKm}
                onChangeText={setEveryKm}
                keyboardType="number-pad"
              />
            ) : null}
            <Button
              title={t.maintenance.addButton}
              loading={busy}
              disabled={!canAddOther}
              onPress={() =>
                void run(async () => {
                  await api.request('/me/maintenance', {
                    method: 'POST',
                    body: {
                      kind: 'other',
                      name: name.trim(),
                      ...(wholeNumber(everyDays) !== undefined
                        ? { everyDays: wholeNumber(everyDays) }
                        : {}),
                      ...(hasOdometer && wholeNumber(everyKm) !== undefined
                        ? { everyKm: wholeNumber(everyKm) }
                        : {}),
                    },
                  });
                  setName('');
                  setEveryDays('');
                  setEveryKm('');
                  setOther(false);
                }, t.maintenance.added(name.trim()))
              }
            />
          </>
        ) : null}
      </Card>

      <ListGroup>
        <ListItem
          icon="receipt-outline"
          title={t.maintenance.expenses}
          subtitle={t.maintenance.expensesHint}
          onPress={() => router.push('/profit')}
        />
      </ListGroup>
    </Screen>
  );
}
