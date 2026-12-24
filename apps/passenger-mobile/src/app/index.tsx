import {
  Banner,
  Body,
  Button,
  Card,
  Hero,
  LanguagePicker,
  NoticesOption,
  OptionCard,
  Screen,
  Segmented,
  Subheading,
  TermsPrompt,
  useApi,
  useAuth,
  useColors,
} from '@vtp/mobile-core';
import type {
  ReferralSummary,
  StopSummary,
  TaxiRide,
  WaitlistEntry,
  WaitlistResumedEntry,
} from '@vtp/shared-types';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { NearMeButton } from '@/components/near-me';
import { useT } from '@/i18n/use-t';
import { isOpenRide } from '@/lib/taxi';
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

type Need = 'long' | 'zone' | 'taxi';

/** The signed-in passenger's own header: who is signed in and the ride in progress, if any. */
function AccountHeader() {
  const { state } = useAuth();
  const { t, shared } = useT();
  const rides = useApi<TaxiRide[]>(state.status === 'signedIn' ? '/me/taxi-rides' : null);
  const referrals = useApi<ReferralSummary>(state.status === 'signedIn' ? '/me/referrals' : null);
  const waitlist = useApi<WaitlistEntry[]>(state.status === 'signedIn' ? '/me/waitlist' : null);
  const resumed = useApi<WaitlistResumedEntry[]>(
    state.status === 'signedIn' ? '/me/waitlist/resumed' : null,
  );
  if (state.status !== 'signedIn') return null;
  const open = rides.data?.find(isOpenRide);
  const name = state.user.firstName ?? state.user.email ?? '';
  return (
    <Card>
      <Subheading>{t.home.hello(name)}</Subheading>
      {open ? (
        <>
          <Body>{t.home.openRide(shared.taxiRideStatus[open.status])}</Body>
          <Button
            title={t.home.viewRide}
            onPress={() => router.push({ pathname: '/taxi/[id]', params: { id: open.id } })}
          />
        </>
      ) : null}
      <Button
        variant="secondary"
        title={t.home.myBookings}
        onPress={() => router.push('/bookings')}
      />
      {resumed.data && resumed.data.length > 0 ? (
        // A route they waited for runs again: said first, because it is the news.
        <Button
          variant="secondary"
          title={t.waitlist.backButton(resumed.data.length)}
          onPress={() => router.push('/waitlist')}
        />
      ) : waitlist.data && waitlist.data.length > 0 ? (
        <Button
          variant="link"
          title={t.waitlist.button(waitlist.data.length)}
          onPress={() => router.push('/waitlist')}
        />
      ) : null}
      {referrals.data?.enabled ? (
        <Button
          variant="link"
          title={t.referrals.button}
          onPress={() => router.push('/referrals')}
        />
      ) : null}
    </Card>
  );
}

export default function SearchScreen() {
  const { state } = useAuth();
  const saved = useSavedTickets();
  const zones = useSellingZones();
  const { from, to, date, setDate, swap, setStop, scope, setScope } = useSearch();
  const usual = useRecentRoutes();
  const { t, locale } = useT();
  const days = upcomingDays(7, undefined, locale, t.home);
  const ready = from && to && from.id !== to.id;
  // Where a zone sells, three needs; elsewhere there is only the long trip and the terminal taxi.
  const [need, setNeed] = useState<Need>(scope === 'suburban' ? 'zone' : 'long');
  const choose = (value: Need) => {
    setNeed(value);
    if (value !== 'taxi') setScope(value === 'zone' ? 'suburban' : 'interurban');
  };
  const needs: { value: Need; label: string }[] = [
    { value: 'long', label: t.home.needLong },
    ...(zones.length ? [{ value: 'zone' as const, label: t.home.needZone }] : []),
    { value: 'taxi', label: t.home.needTaxi },
  ];

  return (
    <Screen>
      <Hero title={t.home.heading} subtitle={t.home.intro} />
      {state.status === 'signedOut' && state.notice ? (
        <Banner tone="info">{state.notice}</Banner>
      ) : null}
      <TermsPrompt />
      <AccountHeader />
      <Button variant="link" title={t.roads.button} onPress={() => router.push('/roads')} />
      <Button
        variant="link"
        title={t.home.lookupBooking}
        onPress={() => router.push('/lookup-booking')}
      />
      <Button variant="link" title={t.home.help} onPress={() => router.push('/help')} />
      {/* Signed out (e.g. the session expired without signal): the paid tickets are still here. */}
      {state.status !== 'signedIn' && saved.bookings.length ? (
        <Button
          title={t.saved.button(saved.bookings.length)}
          onPress={() => router.push('/saved-tickets')}
        />
      ) : null}
      <Segmented label={t.home.need} options={needs} value={need} onChange={choose} />
      {need === 'taxi' ? (
        <Card>
          <Body muted>{t.home.taxiHint}</Body>
          <Button
            title={t.home.askTaxi}
            onPress={() =>
              router.push(
                state.status !== 'signedIn'
                  ? '/sign-in'
                  : zones.length
                    ? { pathname: '/taxi', params: { kind: 'stretch' } }
                    : '/taxi',
              )
            }
          />
        </Card>
      ) : (
        <>
          <Body muted>{need === 'zone' ? t.home.zoneHint : t.home.longHint}</Body>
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
        </>
      )}

      {/* Trip packs, where a zone sells them (ADR-035). */}
      {zones.length ? (
        <OptionCard
          icon="ticket"
          title={t.packs.homeTitle}
          subtitle={t.packs.homeIntro}
          onPress={() => router.push(state.status === 'signedIn' ? '/trip-packs' : '/sign-in')}
        />
      ) : null}

      {state.status === 'signedIn' ? (
        <NoticesOption app="passenger" onPress={() => router.push('/notices')} />
      ) : null}

      {state.status === 'signedIn' ? (
        <Button
          variant="secondary"
          title={t.home.myAccount}
          onPress={() => router.push('/account')}
        />
      ) : (
        <>
          <Subheading>{t.home.accountTitle}</Subheading>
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
