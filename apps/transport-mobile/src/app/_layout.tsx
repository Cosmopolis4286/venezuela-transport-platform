import {
  AuthProvider,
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
  useApi,
  useBarVisible,
  useInbox,
} from '@vtp/mobile-core';
import type { DriverTrip, OrganizationMembershipSummary } from '@vtp/shared-types';
import { View } from 'react-native';
import { Stack, usePathname, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef } from 'react';
import { StatusBar } from 'expo-status-bar';
import { AppLockGate } from '@/components/app-lock-gate';
import { TripInCourseBar } from '@/components/trip-in-course-bar';
import { api } from '@/lib/api';
import { useT } from '@/i18n/use-t';
import { hasWork, transportTabs } from '@/lib/bar-tabs';
import { openNotice } from '@/lib/open-notice';
import { clearLocalData } from '@/lib/local-data';
import { useOutbox, useSendPending } from '@/lib/outbox-store';
import { responseCache } from '@/lib/response-cache';
import { showsTripBar, tripInCourse } from '@/lib/trip-in-course';

function RootNavigator() {
  const { t } = useT();
  const headerOptions = useHeaderOptions();
  const { state } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const signedIn = state.status === 'signedIn';
  // A tapped notification opens the assigned trip or the taxi board.
  const onTapNotice = useCallback(
    (data: Record<string, unknown>) => {
      openNotice(router, data);
    },
    [router],
  );
  usePushNotifications(api, 'transport', signedIn, onTapNotice);
  // Signing out (or deleting the account) leaves nothing on the phone; an expired session keeps
  // what is pending, because the driver signs in again and it still has to be sent.
  const previous = useRef(state.status);
  useEffect(() => {
    const was = previous.current;
    previous.current = state.status;
    if (
      state.status === 'signedOut' &&
      !state.expired &&
      (was === 'signedIn' || was === 'unavailable')
    ) {
      clearLocalData();
    }
  }, [state]);
  // Cash sales, departures and arrivals done without signal go out when it comes back (ADR-051).
  useSendPending(api, signedIn ? state.user.id : null);
  const outbox = useOutbox();
  // The bottom bar: Trabajo only with an active organization; the bell carries the unread notices.
  const memberships = useApi<OrganizationMembershipSummary[]>(
    signedIn ? '/me/organizations' : null,
  );
  // The trip the driver is making, one tap away from any screen. Reloaded as they move around, so
  // leaving or finishing a trip shows or hides the bar without waiting for a pull to refresh.
  const drives = memberships.data?.some((m) => m.permissions.includes('trips.drive')) ?? false;
  const driving = useApi<DriverTrip[]>(signedIn && drives ? '/me/driving' : null);
  const { reload: reloadDriving } = driving;
  useEffect(() => {
    if (signedIn && drives) void reloadDriving();
  }, [pathname, signedIn, drives, reloadDriving]);
  const running = tripInCourse(driving.data);
  const { unread } = useInbox('transport');
  const tabs = transportTabs(hasWork(memberships.data), unread, t.tabs);
  const barVisible = useBarVisible(pathname, tabs);
  if (state.status === 'loading' || state.status === 'unavailable') return <SplashScreen />;
  return (
    <View style={{ flex: 1 }}>
      <View style={{ flex: 1 }}>
        <Stack screenOptions={headerOptions}>
          <Stack.Protected guard={signedIn}>
            <Stack.Screen name="index" options={{ title: t.screens.home }} />
            <Stack.Screen name="application/index" options={{ title: t.screens.application }} />
            <Stack.Screen name="application/edit" options={{ title: t.screens.applicationEdit }} />
            <Stack.Screen name="notices" options={{ title: t.screens.notices }} />
            <Stack.Screen name="work" options={{ title: t.screens.work }} />
            <Stack.Screen name="more" options={{ title: t.screens.more }} />
            <Stack.Screen name="scan" options={{ title: t.screens.scan }} />
            <Stack.Screen name="credential" options={{ title: t.screens.credential }} />
            <Stack.Screen name="scanner" options={{ title: t.screens.scanner }} />
            <Stack.Screen name="trip/[tripId]" options={{ title: t.screens.trip }} />
            <Stack.Screen name="taxi" options={{ title: t.screens.taxi }} />
            <Stack.Screen name="earnings" options={{ title: t.screens.earnings }} />
            <Stack.Screen name="profit" options={{ title: t.screens.profit }} />
            <Stack.Screen name="account" options={{ title: t.screens.account }} />
            <Stack.Screen name="maintenance" options={{ title: t.screens.maintenance }} />
            <Stack.Screen name="operations" options={{ title: t.screens.operations }} />
            <Stack.Screen name="finances" options={{ title: t.screens.finances }} />

            <Stack.Screen name="supervision" options={{ title: t.screens.supervision }} />
            <Stack.Screen name="cash" options={{ title: t.screens.cash }} />
            <Stack.Screen name="photo" options={{ title: t.screens.photo }} />
            <Stack.Screen name="depart-now" options={{ title: t.screens.departNow }} />
            <Stack.Screen name="locality" options={{ title: t.screens.locality }} />
            <Stack.Screen
              name="locality-departure"
              options={{ title: t.screens.localityDeparture }}
            />
            <Stack.Screen name="open-departures" options={{ title: t.screens.openDepartures }} />
            <Stack.Screen name="roads" options={{ title: t.screens.roads }} />
            <Stack.Screen name="help" options={{ title: t.screens.help }} />
          </Stack.Protected>
          <Stack.Protected guard={!signedIn}>
            <Stack.Screen name="sign-in" options={{ headerShown: false }} />
            <Stack.Screen name="register" options={{ headerShown: false }} />
          </Stack.Protected>
        </Stack>
      </View>
      {signedIn && showsTripBar(pathname, running) ? (
        <TripInCourseBar
          trip={running!}
          title={t.tripBar.title}
          action={t.tripBar.open}
          flush={barVisible}
          onPress={() =>
            router.push({ pathname: '/trip/[tripId]', params: { tripId: running!.id } })
          }
        />
      ) : null}
      <ConnectionBar saves pending={outbox.pending.length} flush={barVisible} />
      {signedIn ? (
        <BottomBar
          tabs={tabs}
          pathname={pathname}
          label={t.tabs.menu}
          onPress={(tab) => {
            const move = tabMove(pathname, tab);
            if (move === 'home') router.dismissTo('/');
            else if (move === 'push') router.push(tab.href as never);
            else router.replace(tab.href as never);
          }}
        />
      ) : null}
    </View>
  );
}

export default function RootLayout() {
  return (
    <I18nProvider>
      {/* Saved screens and profile: the app opens and works without signal (ADR-051). */}
      <ThemeProvider>
        <AuthProvider api={api} cache={responseCache}>
          <AppLockGate>
            <ToastProvider>
              <RootNavigator />
            </ToastProvider>
          </AppLockGate>
          <StatusBar style="auto" />
        </AuthProvider>
      </ThemeProvider>
    </I18nProvider>
  );
}
