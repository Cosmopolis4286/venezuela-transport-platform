import {
  Body,
  Button,
  DeleteAccount,
  Heading,
  LanguagePicker,
  ThemePicker,
  ListGroup,
  ListItem,
  NotificationPreferences,
  ProfilePhotoCard,
  Screen,
  SectionLabel,
  SupportButton,
  TelegramConnect,
  TwoStep,
  useAuth,
  useCurrentUser,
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
  const user = useCurrentUser();
  return (
    <Screen>
      <Heading>{t.tabs.more}</Heading>
      <ProfilePhotoCard
        name={[user.firstName, user.lastName].filter(Boolean).join(' ') || (user.email ?? '')}
        subtitle={user.email}
      >
        <Body muted>{t.photo.profileNote}</Body>
        <Button
          variant="outline"
          icon="shield-checkmark-outline"
          title={t.screens.photo}
          onPress={() => router.push('/photo')}
        />
      </ProfilePhotoCard>
      <SectionLabel>{t.more.money}</SectionLabel>
      <ListGroup>
        <ListItem
          icon="cash-outline"
          title={t.more.earnings}
          subtitle={t.more.earningsHint}
          onPress={() => router.push('/earnings')}
        />
        <ListItem
          icon="trending-up-outline"
          title={t.more.profit}
          subtitle={t.more.profitHint}
          onPress={() => router.push('/profit')}
        />
        <ListItem
          icon="wallet-outline"
          title={t.more.account}
          subtitle={t.more.accountHint}
          onPress={() => router.push('/account')}
        />
        <ListItem
          icon="build-outline"
          title={t.more.car}
          subtitle={t.more.carHint}
          onPress={() => router.push('/maintenance')}
        />
      </ListGroup>
      <SectionLabel>{t.more.onTheRoad}</SectionLabel>
      <ListGroup>
        <ListItem
          icon="warning-outline"
          tone="warning"
          title={t.more.roads}
          subtitle={t.more.roadsHint}
          onPress={() => router.push('/roads')}
        />
        <ListItem
          icon="help-circle-outline"
          title={t.more.help}
          subtitle={t.more.helpHint}
          onPress={() => router.push('/help')}
        />
      </ListGroup>
      <SectionLabel>{t.more.preferences}</SectionLabel>
      <LanguagePicker />
      <ThemePicker />
      <NotificationPreferences app="transport" />
      <TelegramConnect app="transport" />
      <SectionLabel>{t.more.security}</SectionLabel>
      <AppLockToggle />
      <TwoStep />
      <SectionLabel>{t.more.myAccount}</SectionLabel>
      <SupportButton />
      <Button
        variant="outline"
        icon="log-out-outline"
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
      <DeleteAccount />
    </Screen>
  );
}
