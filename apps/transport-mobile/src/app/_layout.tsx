import {
  AuthProvider,
  I18nProvider,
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
import type { OrganizationMembershipSummary } from '@vtp/shared-types';
import { View } from 'react-native';
import { Stack, usePathname, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef } from 'react';
import { StatusBar } from 'expo-status-bar';
import { AppLockGate } from '@/components/app-lock-gate';
import { api } from '@/lib/api';
import { hasWork, transportTabs } from '@/lib/bar-tabs';
import { openNotice } from '@/lib/open-notice';
import { clearLocalData } from '@/lib/local-data';
import { useOutbox, useSendPending } from '@/lib/outbox-store';
import { responseCache } from '@/lib/response-cache';

function RootNavigator() {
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
  const { unread } = useInbox('transport');
  const tabs = transportTabs(hasWork(memberships.data), unread);
  const barVisible = useBarVisible(pathname, tabs);
  if (state.status === 'loading' || state.status === 'unavailable') return <SplashScreen />;
  return (
    <View style={{ flex: 1 }}>
      <View style={{ flex: 1 }}>
        <Stack screenOptions={headerOptions}>
          <Stack.Protected guard={signedIn}>
            <Stack.Screen name="index" options={{ title: 'VTP Transportistas' }} />
            <Stack.Screen name="application/index" options={{ title: 'Mi solicitud' }} />
            <Stack.Screen name="application/edit" options={{ title: 'Datos de la solicitud' }} />
            <Stack.Screen name="notices" options={{ title: 'Mis avisos' }} />
            <Stack.Screen name="work" options={{ title: 'Trabajo' }} />
            <Stack.Screen name="more" options={{ title: 'Más' }} />
            <Stack.Screen name="scan" options={{ title: 'Validar boletos' }} />
            <Stack.Screen name="credential" options={{ title: 'Mi credencial' }} />
            <Stack.Screen name="scanner" options={{ title: 'Escanear QR' }} />
            <Stack.Screen name="trip/[tripId]" options={{ title: 'Mi viaje' }} />
            <Stack.Screen name="taxi" options={{ title: 'Taxis y motos' }} />
            <Stack.Screen name="earnings" options={{ title: 'Mis cobros' }} />
            <Stack.Screen name="profit" options={{ title: 'Mi ganancia' }} />
            <Stack.Screen name="account" options={{ title: 'Mi cuenta' }} />
            <Stack.Screen name="maintenance" options={{ title: 'Mi carro' }} />
            <Stack.Screen name="operations" options={{ title: 'Operaciones' }} />
            <Stack.Screen name="finances" options={{ title: 'Cobros' }} />

            <Stack.Screen name="supervision" options={{ title: 'Supervisión' }} />
            <Stack.Screen name="cash" options={{ title: 'Ventas en efectivo' }} />
            <Stack.Screen name="photo" options={{ title: 'Mi foto' }} />
            <Stack.Screen name="depart-now" options={{ title: 'Voy saliendo' }} />
            <Stack.Screen name="locality" options={{ title: 'Mi localidad no está' }} />
            <Stack.Screen name="locality-departure" options={{ title: 'Salida a una localidad' }} />
            <Stack.Screen name="open-departures" options={{ title: 'Salidas libres' }} />
            <Stack.Screen name="roads" options={{ title: 'Estado de las vías' }} />
            <Stack.Screen name="help" options={{ title: 'Ayuda y soporte' }} />
          </Stack.Protected>
          <Stack.Protected guard={!signedIn}>
            <Stack.Screen name="sign-in" options={{ headerShown: false }} />
            <Stack.Screen name="register" options={{ headerShown: false }} />
          </Stack.Protected>
        </Stack>
      </View>
      <ConnectionBar saves pending={outbox.pending.length} flush={barVisible} />
      {signedIn ? (
        <BottomBar
          tabs={tabs}
          pathname={pathname}
          label="Menú principal"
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
    // Staff screens are Spanish only for now (passenger app: es, en, pt-BR).
    <I18nProvider fixedLocale="es">
      {/* Saved screens and profile: the app opens and works without signal (ADR-051). */}
      <AuthProvider api={api} cache={responseCache}>
        <AppLockGate>
          <ToastProvider>
            <RootNavigator />
          </ToastProvider>
        </AppLockGate>
        <StatusBar style="light" />
      </AuthProvider>
    </I18nProvider>
  );
}
