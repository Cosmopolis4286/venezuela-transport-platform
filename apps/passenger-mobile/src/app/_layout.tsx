import {
  AppLockGate,
  AuthProvider,
  Button,
  I18nProvider,
  ThemeProvider,
  ToastProvider,
  SplashScreen,
  useAuth,
  useHeaderOptions,
  usePushNotifications,
  BottomBar,
  ConnectionBar,
  tabMove,
  useBarVisible,
  useInbox,
} from '@vtp/mobile-core';
import { View } from 'react-native';
import { Stack, usePathname, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { StatusBar } from 'expo-status-bar';
import { useT } from '@/i18n/use-t';
import { openNotice } from '@/lib/open-notice';
import { api } from '@/lib/api';
import { APP_LOCK_SETTING } from '@/lib/app-lock-setting';
import { SavedTicketsView } from '@/components/saved-tickets-view';
import { passengerTabs } from '@/lib/bar-tabs';
import { BookingDraftProvider, useBookingDraft } from '@/lib/booking-draft';
import { clearLastStretch } from '@/lib/last-stretch-store';
import { clearFavoriteRoutes } from '@/lib/favorite-routes-store';
import { clearRecentRoutes } from '@/lib/recent-routes-store';
import { clearSavedTravelers } from '@/lib/saved-travelers-store';
import { clearSavedTickets, useKeepTicketsSaved, useSavedTickets } from '@/lib/saved-tickets-store';
import { responseCache } from '@/lib/response-cache';
import { SearchProvider } from '@/lib/search-context';

function RootNavigator() {
  const { clear: clearBookingDraft } = useBookingDraft();
  const headerOptions = useHeaderOptions();
  const { state } = useAuth();
  const { t } = useT();
  const router = useRouter();
  const pathname = usePathname();
  const signedIn = state.status === 'signedIn';
  // A guest (bought without registering) can still sign in or register: its trips come along.
  const registered = signedIn && !state.user.guest;
  // A tapped notification opens the booking or taxi ride it is about.
  const onTapNotice = useCallback(
    (data: Record<string, unknown>) => {
      openNotice(router, data);
    },
    [router],
  );
  usePushNotifications(api, 'passenger', signedIn, onTapNotice);
  // Paid tickets stay on the phone to show without signal (ADR-050).
  const userId = signedIn ? state.user.id : null;
  useKeepTicketsSaved(api, userId);
  const saved = useSavedTickets();
  // The bottom bar: the main places one tap away, with the unread notices on the bell.
  const { unread } = useInbox('passenger');
  const tabs = passengerTabs(signedIn, t.bar, unread);
  const barVisible = useBarVisible(pathname, tabs);
  const [showSaved, setShowSaved] = useState(false);
  const previous = useRef(state.status);
  useEffect(() => {
    const was = previous.current;
    previous.current = state.status;
    // Signing out (or deleting the account) deletes them; a session that just expired keeps them.
    const signedOutOnPurpose =
      state.status === 'signedOut' &&
      !state.expired &&
      (was === 'signedIn' || was === 'unavailable');
    // Another account on this phone never sees the previous one's tickets.
    const otherAccount = userId !== null && saved.userId !== null && saved.userId !== userId;
    if (signedOutOnPurpose || otherAccount) {
      clearSavedTickets();
      clearRecentRoutes();
      clearFavoriteRoutes();
      clearLastStretch();
      clearSavedTravelers();
      // The names and documents typed for a booking in progress stay in memory otherwise.
      clearBookingDraft();
    }
  }, [state, userId, saved.userId, clearBookingDraft]);

  if (state.status === 'loading') return <SplashScreen />;
  if (state.status === 'unavailable') {
    // No signal to load the session: the saved tickets are still there.
    if (showSaved) return <SavedTicketsView onBack={() => setShowSaved(false)} />;
    return (
      <SplashScreen>
        {saved.bookings.length ? (
          <Button
            variant="secondary"
            title={t.saved.button(saved.bookings.length)}
            onPress={() => setShowSaved(true)}
          />
        ) : null}
      </SplashScreen>
    );
  }
  return (
    <View style={{ flex: 1 }}>
      <View style={{ flex: 1 }}>
        <Stack screenOptions={headerOptions}>
          {/* Searching is public: no account needed to look up departures. */}
          <Stack.Screen name="index" options={{ title: t.nav.home }} />
          <Stack.Screen name="results" options={{ title: t.nav.results }} />
          <Stack.Screen name="plan" options={{ title: t.nav.plan }} />
          <Stack.Screen name="trip" options={{ title: t.nav.trip }} />
          <Stack.Screen name="saved-tickets" options={{ title: t.nav.savedTickets }} />
          <Stack.Screen name="route-live" options={{ title: t.liveMap.routeTitle }} />
          <Stack.Screen name="roads" options={{ title: t.nav.roads }} />
          <Stack.Screen name="lookup-booking" options={{ title: t.nav.lookup }} />
          <Stack.Screen name="help" options={{ title: t.nav.help }} />
          <Stack.Screen
            name="stop-picker"
            options={{ title: t.nav.stopPicker, presentation: 'modal' }}
          />
          <Stack.Protected guard={signedIn}>
            <Stack.Screen name="notices" options={{ title: t.nav.notices }} />
            <Stack.Screen name="account" options={{ title: t.nav.account }} />
            <Stack.Screen name="referrals" options={{ title: t.nav.referrals }} />
            <Stack.Screen name="waitlist" options={{ title: t.nav.waitlist }} />
            <Stack.Screen name="passengers" options={{ title: t.nav.passengers }} />
            <Stack.Screen name="booking/[id]" options={{ title: t.nav.booking }} />
            <Stack.Screen name="bookings" options={{ title: t.nav.bookings }} />
            <Stack.Screen name="taxi/index" options={{ title: t.nav.taxiRequest }} />
            <Stack.Screen name="taxi/[id]" options={{ title: t.nav.taxiRide }} />
            <Stack.Screen name="trip-packs/index" options={{ title: t.nav.tripPacks }} />
            <Stack.Screen name="trip-packs/[id]" options={{ title: t.nav.tripPack }} />
            <Stack.Screen name="trip-packs/week" options={{ title: t.packs.weekTitle }} />
          </Stack.Protected>
          <Stack.Protected guard={!registered}>
            <Stack.Screen name="sign-in" options={{ headerShown: false }} />
            <Stack.Screen name="register" options={{ headerShown: false }} />
          </Stack.Protected>
        </Stack>
      </View>
      <ConnectionBar flush={barVisible} />
      <BottomBar
        tabs={tabs}
        pathname={pathname}
        label={t.bar.label}
        onPress={(tab) => {
          const move = tabMove(pathname, tab);
          if (move === 'home') router.dismissTo('/');
          else if (move === 'push') router.push(tab.href as never);
          else router.replace(tab.href as never);
        }}
      />
    </View>
  );
}

export default function RootLayout() {
  return (
    // The device's language by default; the passenger can choose another on the home screen.
    <I18nProvider>
      <ThemeProvider>
        <AuthProvider api={api} cache={responseCache}>
          {/* Optional lock on open (off until the passenger turns it on in "Mi cuenta"). */}
          <AppLockGate setting={APP_LOCK_SETTING} appName="VTP">
            <SearchProvider>
              <BookingDraftProvider>
                <ToastProvider>
                  <RootNavigator />
                </ToastProvider>
              </BookingDraftProvider>
            </SearchProvider>
          </AppLockGate>
          <StatusBar style="auto" />
        </AuthProvider>
      </ThemeProvider>
    </I18nProvider>
  );
}
