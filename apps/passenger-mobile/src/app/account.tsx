import {
  AppLockToggle,
  Badge,
  Body,
  Button,
  Card,
  DeleteAccount,
  Field,
  Heading,
  LanguagePicker,
  ThemePicker,
  ListGroup,
  ListItem,
  Notice,
  Row,
  Screen,
  SectionLabel,
  Subheading,
  SupportButton,
  NotificationPreferences,
  TelegramConnect,
  TermsPrompt,
  TwoStep,
  useApi,
  useAuth,
  useColors,
  useCurrentUser,
  userMessage,
  VerifyPhone,
  Text,
} from '@vtp/mobile-core';
import type { OrganizationMembershipSummary } from '@vtp/shared-types';
import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { APP_LOCK_SETTING } from '@/lib/app-lock-setting';
import { TicketLockToggle } from '@/components/ticket-lock-toggle';
import { ProfilePhotoCard } from '@/components/profile-photo-card';
import { useT } from '@/i18n/use-t';

/** The person's initials in a teal circle: the photo card below is the real picture. */
function Initials({ name }: { name: string }) {
  const colors = useColors();
  const letters = name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w.charAt(0).toUpperCase())
    .join('');
  return (
    <View
      style={{
        width: 64,
        height: 64,
        borderRadius: 32,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: colors.primary,
      }}
    >
      <Text style={{ color: colors.primaryText, fontSize: 24, fontWeight: '800' }}>
        {letters || '?'}
      </Text>
    </View>
  );
}

export default function Account() {
  const user = useCurrentUser();
  const { signOut } = useAuth();
  const { t } = useT();
  const [leaving, setLeaving] = useState(false);
  const name = [user.firstName, user.lastName].filter(Boolean).join(' ');
  // An account is a person's, not a role's (ADR-355): the same one may also work with a company.
  const work = useApi<OrganizationMembershipSummary[]>(user.guest ? null : '/me/organizations');
  const companies = (work.data ?? []).map(
    (m) => m.organization.tradeName ?? m.organization.legalName,
  );

  if (user.guest) return <GuestAccount />;

  return (
    <Screen>
      <Row>
        <Initials name={name || (user.email ?? '')} />
        <View style={{ flex: 1 }}>
          <Heading>{name || t.account.hello(null)}</Heading>
          <Body muted>{t.account.yourAccount}</Body>
        </View>
      </Row>
      <TermsPrompt />
      <ProfilePhotoCard />
      <SectionLabel>{t.account.contact}</SectionLabel>
      <ListGroup>
        {user.email ? (
          <ListItem
            icon="mail-outline"
            title={user.email}
            right={
              <Badge
                label={user.emailVerified ? t.account.verified : t.account.unverified}
                tone={user.emailVerified ? 'success' : 'warning'}
              />
            }
          />
        ) : null}
        {user.phone ? (
          <ListItem
            icon="call-outline"
            title={user.phone}
            right={
              <Badge
                label={user.phoneVerified ? t.account.verified : t.account.unverified}
                tone={user.phoneVerified ? 'success' : 'warning'}
              />
            }
          />
        ) : null}
      </ListGroup>
      {companies.length ? (
        <Card>
          <Subheading>{t.account.alsoWorks(companies)}</Subheading>
          <Body>{t.account.useDriverApp}</Body>
        </Card>
      ) : null}
      <VerifyPhone />
      <SectionLabel>{t.account.security}</SectionLabel>
      <TwoStep />
      <AppLockToggle setting={APP_LOCK_SETTING} appName="VTP" />
      <TicketLockToggle />
      <SectionLabel>{t.account.preferences}</SectionLabel>
      <LanguagePicker />
      <ThemePicker />
      <NotificationPreferences app="passenger" />
      <TelegramConnect app="passenger" />
      <SectionLabel>{t.account.helpSection}</SectionLabel>
      <SupportButton />
      <Button
        variant="outline"
        icon="log-out-outline"
        title={t.account.signOut}
        loading={leaving}
        onPress={() => {
          setLeaving(true);
          void signOut();
        }}
      />
      <DeleteAccount />
    </Screen>
  );
}

/**
 * A guest (bought without registering, ADR-034): its trips are on this phone. Creating the
 * account keeps them; signing in to an existing one moves them there.
 */
function GuestAccount() {
  const { upgradeGuest } = useAuth();
  const { t } = useT();
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: 'error' | 'success'; text: string } | null>(null);
  const ready = firstName.trim() && lastName.trim() && email.includes('@') && password.length >= 10;

  const create = async () => {
    setBusy(true);
    setMessage(null);
    try {
      await upgradeGuest({
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        email: email.trim(),
        password,
      });
      setMessage({ tone: 'success', text: t.account.created });
    } catch (e) {
      setMessage({ tone: 'error', text: userMessage(e) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen>
      <Heading>{t.account.guestTitle}</Heading>
      <Body>{t.account.guestIntro}</Body>
      <Button title={t.account.myTrips} onPress={() => router.push('/bookings')} />
      <Card>
        <Subheading>{t.account.createAccount}</Subheading>
        <Field
          label={t.account.firstName}
          value={firstName}
          onChangeText={setFirstName}
          autoCapitalize="words"
          autoComplete="given-name"
          textContentType="givenName"
        />
        <Field
          label={t.account.lastName}
          value={lastName}
          onChangeText={setLastName}
          autoCapitalize="words"
          autoComplete="family-name"
          textContentType="familyName"
        />
        <Field
          label={t.account.email}
          value={email}
          onChangeText={setEmail}
          keyboardType="email-address"
          autoCapitalize="none"
          autoComplete="email"
        />
        <Field
          label={t.account.password}
          value={password}
          onChangeText={setPassword}
          secureTextEntry
          autoComplete="new-password"
        />
        <Notice message={message} />
        <Button
          title={t.account.createAccount}
          loading={busy}
          disabled={!ready}
          onPress={() => void create()}
        />
      </Card>
      <Button
        variant="secondary"
        title={t.account.haveAccount}
        onPress={() => router.push('/sign-in')}
      />
      <SupportButton />
      <LanguagePicker />
      <ThemePicker />
    </Screen>
  );
}
