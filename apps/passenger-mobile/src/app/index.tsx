import {
  Banner,
  Body,
  Button,
  Card,
  Heading,
  LanguagePicker,
  Screen,
  Segmented,
  Subheading,
  TermsPrompt,
  useAuth,
  useColors,
} from '@vtp/mobile-core';
import type { StopSummary } from '@vtp/shared-types';
import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { NearMeButton } from '@/components/near-me';
import { useT } from '@/i18n/use-t';
import { saveRecentRoute, useRecentRoutes } from '@/lib/recent-routes-store';
import { useSavedTickets } from '@/lib/saved-tickets-store';
import { useSellingZones } from '@/lib/zones';
import { upcomingDays } from '@/lib/dates';
import { useSearch } from '@/lib/search-context';

function StopButton({
  label,
  stop,
  onPress,
}: {
  label: string;
  stop: StopSummary | null;
  onPress: () => void;
}) {
  const colors = useColors();
  const { t } = useT();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${label}: ${stop ? `${stop.city}, ${stop.name}` : t.home.notChosen}`}
      onPress={onPress}
      style={[styles.stop, { borderColor: colors.border, backgroundColor: colors.card }]}
    >
      <Text style={[styles.stopLabel, { color: colors.muted }]}>{label}</Text>
      <Text style={[styles.stopValue, { color: stop ? colors.text : colors.muted }]}>
        {stop ? stop.city : t.home.pickStop}
      </Text>
      {stop ? <Text style={{ color: colors.muted }}>{stop.name}</Text> : null}
    </Pressable>
  );
}

export default function SearchScreen() {
  const { state } = useAuth();
  const saved = useSavedTickets();
  const zones = useSellingZones();
  const { from, to, date, setDate, swap, setStop } = useSearch();
  const usual = useRecentRoutes();
  const { t, locale } = useT();
  const days = upcomingDays(7, undefined, locale, t.home);
  const ready = from && to && from.id !== to.id;

  return (
    <Screen>
      <Heading>{t.home.heading}</Heading>
      <Body muted>{t.home.intro}</Body>
      {state.status === 'signedOut' && state.notice ? (
        <Banner tone="info">{state.notice}</Banner>
      ) : null}
      <TermsPrompt />
      {/* Signed out (e.g. the session expired without signal): the paid tickets are still here. */}
      {state.status !== 'signedIn' && saved.bookings.length ? (
        <Button
          title={t.saved.button(saved.bookings.length)}
          onPress={() => router.push('/saved-tickets')}
        />
      ) : null}
      <Card>
        <StopButton
          label={t.home.origin}
          stop={from}
          onPress={() => router.push({ pathname: '/stop-picker', params: { field: 'from' } })}
        />
        <NearMeButton />
        <View style={styles.swap}>
          <Button variant="link" title={t.home.swap} onPress={swap} disabled={!from && !to} />
        </View>
        <StopButton
          label={t.home.destination}
          stop={to}
          onPress={() => router.push({ pathname: '/stop-picker', params: { field: 'to' } })}
        />
        <Segmented
          label={t.home.date}
          options={days}
          value={days.some((d) => d.value === date) ? date : days[0]!.value}
          onChange={setDate}
        />
        {from && to && from.id === to.id ? <Body muted>{t.home.sameStop}</Body> : null}
        <Button
          title={t.home.search}
          disabled={!ready}
          onPress={() => {
            if (from && to) saveRecentRoute({ from, to });
            router.push('/results');
          }}
        />
      </Card>

      {/* "Mi ruta de siempre": one tap to search the same trip again, for today. */}
      {usual.length ? (
        <Card>
          <Subheading>{t.home.usualTitle}</Subheading>
          <Body muted>{t.home.usualHint}</Body>
          {usual.map((r) => (
            <Button
              key={`${r.from.id}-${r.to.id}`}
              variant="secondary"
              title={`${r.from.city} → ${r.to.city}`}
              onPress={() => {
                setStop('from', r.from);
                setStop('to', r.to);
                setDate(days[0]!.value);
                saveRecentRoute(r);
                router.push('/results');
              }}
            />
          ))}
        </Card>
      ) : null}

      {/* Where a zone sells (ADR-028): trip packs and taxis or motorcycles by stretch (ADR-035). */}
      {zones.length ? (
        <Card>
          <Subheading>{t.packs.homeTitle}</Subheading>
          <Body muted>{t.packs.homeIntro}</Body>
          <Button
            variant="secondary"
            title={t.packs.homeButton}
            onPress={() => router.push(state.status === 'signedIn' ? '/trip-packs' : '/sign-in')}
          />
        </Card>
      ) : null}
      {zones.length ? (
        <Card>
          <Subheading>{t.ride.homeTitle}</Subheading>
          <Body muted>{t.ride.homeIntro}</Body>
          <Button
            variant="secondary"
            title={t.ride.homeButton}
            onPress={() =>
              router.push(
                state.status === 'signedIn'
                  ? { pathname: '/taxi', params: { kind: 'stretch' } }
                  : '/sign-in',
              )
            }
          />
        </Card>
      ) : null}

      <Card>
        <Subheading>{t.home.taxiTitle}</Subheading>
        <Body muted>{t.home.taxiIntro}</Body>
        <Button
          variant="secondary"
          title={t.home.taxiButton}
          onPress={() => router.push(state.status === 'signedIn' ? '/taxi' : '/sign-in')}
        />
      </Card>

      <Subheading>{t.home.accountTitle}</Subheading>
      {state.status === 'signedIn' ? (
        <Button
          variant="secondary"
          title={t.home.myAccount}
          onPress={() => router.push('/account')}
        />
      ) : (
        <>
          <Body muted>{t.home.signInPrompt}</Body>
          <Button
            variant="secondary"
            title={t.home.signIn}
            onPress={() => router.push('/sign-in')}
          />
        </>
      )}
      <LanguagePicker />
    </Screen>
  );
}

const styles = StyleSheet.create({
  stop: { borderWidth: 1, borderRadius: 10, padding: 12, gap: 2 },
  stopLabel: { fontSize: 12, fontWeight: '600', textTransform: 'uppercase' },
  stopValue: { fontSize: 18, fontWeight: '600' },
  swap: { alignItems: 'center', marginVertical: -6 },
});
