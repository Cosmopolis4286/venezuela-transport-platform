import {
  Banner,
  Body,
  Button,
  Card,
  Hero,
  LanguagePicker,
  ListGroup,
  ListItem,
  OptionCard,
  Screen,
  SectionLabel,
  Segmented,
  Subheading,
  TermsPrompt,
  useApi,
  useAuth,
  useColors,
  Text,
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
import { Pressable, StyleSheet, View } from 'react-native';
import { useNearMe } from '@/components/near-me';
import { useT } from '@/i18n/use-t';
import { isOpenRide } from '@/lib/taxi';
import { isFavorite, withoutFavorites } from '@/lib/favorite-routes';
import { toggleFavoriteRoute, useFavoriteRoutes } from '@/lib/favorite-routes-store';
import { saveRecentRoute, useRecentRoutes } from '@/lib/recent-routes-store';
import { useSavedTickets } from '@/lib/saved-tickets-store';
import { useSellingZones } from '@/lib/zones';
import { upcomingDays } from '@/lib/dates';
import { useSearch } from '@/lib/search-context';

function StopButton({
  label,
  stop,
  marker,
  onPress,
}: {
  label: string;
  stop: StopSummary | null;
  /** The dot of the origin or the square of the destination, as in the maps of other apps. */
  marker: 'origin' | 'destination';
  onPress: () => void;
}) {
  const colors = useColors();
  const { t } = useT();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${label}: ${stop ? `${stop.city}, ${stop.name}` : t.home.notChosen}`}
      onPress={onPress}
      style={[styles.stop, { backgroundColor: colors.surface }]}
    >
      <View
        style={
          marker === 'origin'
            ? [styles.dot, { borderColor: colors.primary }]
            : [styles.square, { backgroundColor: colors.brand }]
        }
      />
      <View style={styles.stopText}>
        <Text style={[styles.stopLabel, { color: colors.muted }]}>{label}</Text>
        <Text style={[styles.stopValue, { color: stop ? colors.text : colors.muted }]}>
          {stop ? stop.city : t.home.pickStop}
        </Text>
        {stop ? <Text style={{ color: colors.muted }}>{stop.name}</Text> : null}
      </View>
    </Pressable>
  );
}

type Need = 'long' | 'zone' | 'taxi';

/** The signed-in passenger's ride in progress, said first because it is the news. */
function OpenRide() {
  const { state } = useAuth();
  const { t, shared } = useT();
  const rides = useApi<TaxiRide[]>(state.status === 'signedIn' ? '/me/taxi-rides' : null);
  const open = rides.data?.find(isOpenRide);
  if (!open) return null;
  return (
    <Card>
      <Body>{t.home.openRide(shared.taxiRideStatus[open.status])}</Body>
      <Button
        title={t.home.viewRide}
        icon="car"
        onPress={() => router.push({ pathname: '/taxi/[id]', params: { id: open.id } })}
      />
    </Card>
  );
}

/** The shortcuts under the search: a grouped list instead of a pile of underlined links. */
function Shortcuts() {
  const { state } = useAuth();
  const saved = useSavedTickets();
  const { t } = useT();
  const signedIn = state.status === 'signedIn';
  const referrals = useApi<ReferralSummary>(signedIn ? '/me/referrals' : null);
  const waitlist = useApi<WaitlistEntry[]>(signedIn ? '/me/waitlist' : null);
  const resumed = useApi<WaitlistResumedEntry[]>(signedIn ? '/me/waitlist/resumed' : null);
  const waiting = waitlist.data?.length ?? 0;
  const back = resumed.data?.length ?? 0;
  const [more, setMore] = useState(false);
  return (
    <>
      <SectionLabel>{t.home.shortcuts}</SectionLabel>
      <ListGroup>
        {/* Signed out (e.g. the session expired without signal): the paid tickets are still here. */}
        {!signedIn && saved.bookings.length ? (
          <ListItem
            icon="ticket-outline"
            title={t.saved.button(saved.bookings.length)}
            onPress={() => router.push('/saved-tickets')}
          />
        ) : null}
        {back > 0 ? (
          // A route they waited for runs again: said first, because it is the news.
          <ListItem
            icon="notifications-outline"
            tone="warning"
            title={t.waitlist.backButton(back)}
            onPress={() => router.push('/waitlist')}
          />
        ) : waiting > 0 ? (
          <ListItem
            icon="time-outline"
            title={t.waitlist.button(waiting)}
            onPress={() => router.push('/waitlist')}
          />
        ) : null}
        <ListItem
          icon="trail-sign-outline"
          title={t.roads.button}
          onPress={() => router.push('/roads')}
        />
        <ListItem
          icon="help-circle-outline"
          title={t.home.help}
          onPress={() => router.push('/help')}
        />
        {/* The less common ones stay one tap away, so the home is not a pile of rows. */}
        {more ? (
          <>
            <ListItem
              icon="search-outline"
              title={t.home.lookupBooking}
              onPress={() => router.push('/lookup-booking')}
            />
            {referrals.data?.enabled ? (
              <ListItem
                icon="gift-outline"
                title={t.referrals.button}
                onPress={() => router.push('/referrals')}
              />
            ) : null}
          </>
        ) : (
          <ListItem
            icon="ellipsis-horizontal-circle-outline"
            title={t.home.moreShortcuts}
            onPress={() => setMore(true)}
          />
        )}
      </ListGroup>
    </>
  );
}

export default function SearchScreen() {
  const { state } = useAuth();
  const zones = useSellingZones();
  const { from, to, date, setDate, swap, setStop, scope, setScope } = useSearch();
  const nearMe = useNearMe();
  const recent = useRecentRoutes();
  const favorites = useFavoriteRoutes();
  const usual = withoutFavorites(recent, favorites);
  const current = from && to && from.id !== to.id ? { from, to } : null;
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
  const name = state.status === 'signedIn' ? (state.user.firstName ?? state.user.email ?? '') : '';

  return (
    <Screen>
      <Hero
        title={state.status === 'signedIn' ? t.home.hello(name) : t.home.heading}
        subtitle={state.status === 'signedIn' ? t.home.heading : t.home.intro}
      />
      {state.status === 'signedOut' && state.notice ? (
        <Banner tone="info">{state.notice}</Banner>
      ) : null}
      <OpenRide />
      {/* The search comes first: it is what almost everyone opens the app for. */}
      <Card>
        <Segmented
          variant="tabs"
          label={t.home.need}
          options={needs}
          value={need}
          onChange={choose}
        />
        {need === 'taxi' ? (
          <>
            <Body muted>{t.home.taxiHint}</Body>
            <Button
              title={t.home.askTaxi}
              icon="car"
              onPress={() =>
                router.push(
                  zones.length ? { pathname: '/taxi', params: { kind: 'stretch' } } : '/taxi',
                )
              }
            />
          </>
        ) : (
          <>
            <StopButton
              label={t.home.origin}
              stop={from}
              marker="origin"
              onPress={() => router.push({ pathname: '/stop-picker', params: { field: 'from' } })}
            />
            <View style={styles.between}>
              <Button
                variant="link"
                title={t.home.nearMe}
                onPress={nearMe.locate}
                disabled={nearMe.disabled}
              />
              <Button variant="link" title={t.home.swap} onPress={swap} disabled={!from && !to} />
            </View>
            <StopButton
              label={t.home.destination}
              stop={to}
              marker="destination"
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
              icon="search"
              disabled={!ready}
              onPress={() => {
                if (from && to) saveRecentRoute({ from, to });
                router.push('/results');
              }}
            />
            {current ? (
              <Button
                variant="link"
                icon={isFavorite(favorites, current) ? 'star' : 'star-outline'}
                title={isFavorite(favorites, current) ? t.home.favoriteRemove : t.home.favoriteAdd}
                onPress={() => toggleFavoriteRoute(current)}
              />
            ) : null}
            {/* What the two modes mean and the location promise: small, below the button. */}
            <Body muted small>
              {need === 'zone' ? t.home.zoneHint : t.home.longHint}{' '}
              {nearMe.note ?? t.home.nearPrivacy}
            </Body>
          </>
        )}
      </Card>
      <TermsPrompt />

      {/* Starred routes ("Casa → Trabajo"): one tap to search them again, for today. */}
      {need !== 'taxi' && favorites.length ? (
        <>
          <SectionLabel>{t.home.favoritesTitle}</SectionLabel>
          <ListGroup>
            {favorites.map((r) => (
              <ListItem
                key={`fav-${r.from.id}-${r.to.id}`}
                icon="star"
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
          </ListGroup>
        </>
      ) : null}
      {/* "Mi ruta de siempre": one tap to search the same trip again, for today. */}
      {need !== 'taxi' && usual.length ? (
        <>
          <SectionLabel>{t.home.usualTitle}</SectionLabel>
          <ListGroup>
            {usual.map((r) => (
              <ListItem
                key={`${r.from.id}-${r.to.id}`}
                icon="repeat-outline"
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
          </ListGroup>
        </>
      ) : null}

      {/* Trip packs, where a zone sells them (ADR-035). */}
      {zones.length ? (
        <OptionCard
          icon="ticket"
          title={t.packs.homeTitle}
          subtitle={t.packs.homeIntro}
          onPress={() => router.push(state.status === 'signedIn' ? '/trip-packs' : '/sign-in')}
        />
      ) : null}

      <Shortcuts />

      {state.status !== 'signedIn' ? (
        <Card>
          <Subheading>{t.home.accountTitle}</Subheading>
          <Body muted>{t.home.signInPrompt}</Body>
          <Button
            variant="secondary"
            title={t.home.signIn}
            onPress={() => router.push('/sign-in')}
          />
        </Card>
      ) : null}
      <LanguagePicker />
    </Screen>
  );
}

const styles = StyleSheet.create({
  stop: { flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: 16, padding: 12 },
  stopText: { flex: 1, gap: 2 },
  dot: { width: 14, height: 14, borderRadius: 7, borderWidth: 4 },
  square: { width: 12, height: 12, borderRadius: 3 },
  stopLabel: { fontSize: 13, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.4 },
  stopValue: { fontSize: 17, fontWeight: '700' },
  between: { flexDirection: 'row', justifyContent: 'space-between', marginVertical: -6 },
});
