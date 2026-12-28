import {
  DeleteAccount,
  LanguagePicker,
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
import { useT } from '@/i18n/use-t';
import { unsentWork } from '@/lib/local-data';

/**
 * «Más» of the bottom bar: money, the car, help and the account. It holds what used to sit at the
 * foot of the home screen, which is now shorter.
 */
export default function More() {
  const { signOut } = useAuth();
  const { t } = useT();
  return (
    <Screen>
      <Subheading>{t.more.money}</Subheading>
      <OptionCard
        icon="cash"
        title={t.more.earnings}
        subtitle={t.more.earningsHint}
        onPress={() => router.push('/earnings')}
      />
      <OptionCard
        icon="trending-up"
        tone="brand"
        title={t.more.profit}
        subtitle={t.more.profitHint}
        onPress={() => router.push('/profit')}
      />
      <OptionCard
        icon="wallet"
        title={t.more.account}
        subtitle={t.more.accountHint}
        onPress={() => router.push('/account')}
      />
      <OptionCard
        icon="car"
        title={t.more.car}
        subtitle={t.more.carHint}
        onPress={() => router.push('/maintenance')}
      />
      <Subheading>{t.more.onTheRoad}</Subheading>
      <OptionCard
        icon="warning"
        tone="brand"
        title={t.more.roads}
        subtitle={t.more.roadsHint}
        onPress={() => router.push('/roads')}
      />
      <OptionCard
        icon="help-circle"
        title={t.more.help}
        subtitle={t.more.helpHint}
        onPress={() => router.push('/help')}
      />
      <Subheading>{t.more.myAccount}</Subheading>
      <LanguagePicker />
      <AppLockToggle />
      <Button
        variant="secondary"
        title={t.more.signOut}
        onPress={() => {
          const unsent = unsentWork();
          if (unsent === 0) return void signOut();
          // Without signal the sales, departures and boardings waiting here would be lost.
          Alert.alert(t.more.unsentTitle, t.more.unsentBody(unsent), [
            { text: t.more.wait, style: 'cancel' },
            {
              text: t.more.signOutAnyway,
              style: 'destructive',
              onPress: () => void signOut(),
            },
          ]);
        }}
      />
      <NotificationPreferences app="transport" />
      <TelegramConnect app="transport" />
      <DeleteAccount />
      <SupportButton />
    </Screen>
  );
}
