import {
  DeleteAccount,
  NotificationPreferences,
  OptionCard,
  Screen,
  Button,
  Subheading,
  SupportButton,
  TelegramConnect,
  useAuth,
} from '@vtp/mobile-core';
import { router } from 'expo-router';
import { Alert } from 'react-native';
import { AppLockToggle } from '@/components/app-lock-toggle';
import { unsentWork } from '@/lib/local-data';

/**
 * «Más» of the bottom bar: money, the car, help and the account. It holds what used to sit at the
 * foot of the home screen, which is now shorter.
 */
export default function More() {
  const { signOut } = useAuth();
  return (
    <Screen>
      <Subheading>Mi dinero</Subheading>
      <OptionCard
        icon="cash"
        title="Mis cobros"
        subtitle="Lo que se te debe y lo que cobraste"
        onPress={() => router.push('/earnings')}
      />
      <OptionCard
        icon="trending-up"
        tone="brand"
        title="Mi ganancia"
        subtitle="Ingresos menos gastos"
        onPress={() => router.push('/profit')}
      />
      <OptionCard
        icon="wallet"
        title="Mi cuenta con la empresa"
        subtitle="Lo que debes tras el reparto y los vales"
        onPress={() => router.push('/account')}
      />
      <OptionCard
        icon="car"
        title="Mi carro"
        subtitle="Mantenimiento y gastos"
        onPress={() => router.push('/maintenance')}
      />
      <Subheading>En el camino</Subheading>
      <OptionCard
        icon="warning"
        tone="brand"
        title="Estado de las vías"
        subtitle="Mira y reporta problemas del camino"
        onPress={() => router.push('/roads')}
      />
      <OptionCard
        icon="help-circle"
        title="Ayuda y soporte"
        subtitle="Preguntas, guías y novedades"
        onPress={() => router.push('/help')}
      />
      <Subheading>Mi cuenta</Subheading>
      <AppLockToggle />
      <Button
        variant="secondary"
        title="Cerrar sesión"
        onPress={() => {
          const unsent = unsentWork();
          if (unsent === 0) return void signOut();
          // Without signal the sales, departures and boardings waiting here would be lost.
          Alert.alert(
            'Hay trabajo sin enviar',
            `Tienes ${unsent} ${unsent === 1 ? 'registro' : 'registros'} hechos sin señal que aún no se enviaron. Si cierras sesión ahora se pierden. Espera a tener señal o cierra de todos modos.`,
            [
              { text: 'Esperar', style: 'cancel' },
              {
                text: 'Cerrar de todos modos',
                style: 'destructive',
                onPress: () => void signOut(),
              },
            ],
          );
        }}
      />
      <NotificationPreferences app="transport" />
      <TelegramConnect app="transport" />
      <DeleteAccount />
      <SupportButton />
    </Screen>
  );
}
