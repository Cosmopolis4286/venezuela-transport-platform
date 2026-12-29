import { PASSWORD_MIN_LENGTH } from '@vtp/shared-types';
import { useState } from 'react';
import { ApiError, userMessage } from '../api/errors';
import { useAuth } from '../auth/auth-context';
import { useI18n } from '../i18n/i18n-context';
import { LegalLinks } from '../legal/legal-links';
import { Ionicons } from '@expo/vector-icons';
import { Banner, Button, Field, PageTitle, Screen } from '../ui/components';
import { Pressable, View } from 'react-native';
import { StrengthMeter } from '../ui/strength-meter';
import { useColors } from '../ui/theme';

const PASSWORD_MIN = PASSWORD_MIN_LENGTH;

export function RegisterScreen({ onSignIn }: { onSignIn: () => void }) {
  const { register } = useAuth();
  const t = useI18n().core.register;
  const [form, setForm] = useState({ firstName: '', lastName: '', email: '', password: '' });
  const [accepted, setAccepted] = useState(false);
  const colors = useColors();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (key: keyof typeof form) => (value: string) =>
    setForm((f) => ({ ...f, [key]: value }));
  const tooShort = form.password.length > 0 && form.password.length < PASSWORD_MIN;
  const complete =
    form.firstName.trim() &&
    form.lastName.trim() &&
    form.email.trim() &&
    form.password.length >= PASSWORD_MIN &&
    accepted;

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      await register({
        firstName: form.firstName.trim(),
        lastName: form.lastName.trim(),
        email: form.email.trim(),
        password: form.password,
      });
    } catch (e) {
      setError(e instanceof ApiError && e.code === 'CONFLICT' ? t.emailTaken : userMessage(e));
      setBusy(false);
    }
  };

  return (
    <Screen safeTop>
      <PageTitle title={t.title} subtitle={t.intro} />
      <Field
        label={t.firstName}
        value={form.firstName}
        onChangeText={set('firstName')}
        autoComplete="given-name"
      />
      <Field
        label={t.lastName}
        value={form.lastName}
        onChangeText={set('lastName')}
        autoComplete="family-name"
      />
      <Field
        label={t.emailAddress}
        value={form.email}
        onChangeText={set('email')}
        keyboardType="email-address"
        autoCapitalize="none"
        autoComplete="email"
        textContentType="username"
      />
      <Field
        label={t.password}
        value={form.password}
        onChangeText={set('password')}
        secureTextEntry
        autoComplete="new-password"
        textContentType="newPassword"
        hint={form.password ? undefined : t.atLeast(PASSWORD_MIN)}
        error={tooShort ? t.atLeast(PASSWORD_MIN) : undefined}
      />
      <StrengthMeter password={form.password} />
      <View style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start' }}>
        <Pressable
          accessibilityRole="checkbox"
          accessibilityState={{ checked: accepted }}
          onPress={() => setAccepted((a) => !a)}
          hitSlop={10}
          style={{
            width: 28,
            height: 28,
            borderRadius: 8,
            borderWidth: 2,
            borderColor: accepted ? colors.primary : colors.text,
            backgroundColor: accepted ? colors.primary : 'transparent',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          {accepted ? <Ionicons name="checkmark" size={20} color={colors.primaryText} /> : null}
        </Pressable>
        <View style={{ flex: 1 }}>
          <LegalLinks prefix="accept" />
        </View>
      </View>
      {error ? <Banner tone="error">{error}</Banner> : null}
      <Button size="large" title={t.submit} onPress={submit} loading={busy} disabled={!complete} />
      <Button variant="link" title={t.haveAccount} onPress={onSignIn} />
    </Screen>
  );
}
