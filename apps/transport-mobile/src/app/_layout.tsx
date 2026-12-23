import {
  AuthProvider,
  I18nProvider,
  ToastProvider,
  SplashScreen,
  useAuth,
  useHeaderOptions,
  usePushNotifications,
  ConnectionBar,
} from '@vtp/mobile-core';
import { View } from 'react-native';
import { Stack, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef } from 'react';
import { StatusBar } from 'expo-status-bar';
import { AppLockGate } from '@/components/app-lock-gate';
import { api } from '@/lib/api';
import { openNotice } from '@/lib/open-notice';
import { clearLocalData } from '@/lib/local-data';
import { useOutbox, useSendPending } from '@/lib/outbox-store';
import { responseCache } from '@/lib/response-cache';

function RootNavigator() {
  const headerOptions = useHeaderOptions();
  const { state } = useAuth();
  const router = useRouter();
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
            <Stack.Screen name="scan" options={{ title: 'Validar boletos' }} />
            <Stack.Screen name="credential" options={{ title: 'Mi credencial' }} />
            <Stack.Screen name="scanner" options={{ title: 'Escanear QR' }} />
            <Stack.Screen name="trip/[tripId]" options={{ title: 'Mi viaje' }} />
            <Stack.Screen name="taxi" options={{ title: 'Taxis y motos' }} />
            <Stack.Screen name="earnings" options={{ title: 'Mis cobros' }} />
            <Stack.Screen name="profit" options={{ title: 'Mi ganancia' }} />
            <Stack.Screen name="maintenance" options={{ title: 'Mi carro' }} />
            <Stack.Screen name="operations" options={{ title: 'Operaciones' }} />
            <Stack.Screen name="finances" options={{ title: 'Cobros' }} />

            <Stack.Screen name="supervision" options={{ title: 'Supervisión' }} />
            <Stack.Screen name="cash" options={{ title: 'Ventas en efectivo' }} />
            <Stack.Screen name="photo" options={{ title: 'Mi foto' }} />
            <Stack.Screen name="depart-now" options={{ title: 'Voy saliendo' }} />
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
      <ConnectionBar saves pending={outbox.pending.length} />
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
