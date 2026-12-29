import {
  Badge,
  Banner,
  Body,
  Button,
  Card,
  Heading,
  LoadError,
  PageTitle,
  Row,
  Screen,
  useApi,
  useAuth,
  userMessage,
} from '@vtp/mobile-core';
import { type IssuedStaffCredential, type StaffCredential } from '@vtp/shared-types';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, View } from 'react-native';
import { useT } from '@/i18n/use-t';
import { QrCode } from '@/components/qr-code';
import { shownCredential } from '@/lib/staff-credential';
import {
  clearStoredCredential,
  readStoredCredential,
  saveStoredCredential,
  type StoredCredential,
} from '@/lib/staff-credential-store';

/**
 * The member's staff credential (ADR-087): a QR that proves who they are and that they still work
 * for the organization. It has no personal data and gives no permission; whoever reads it sees the
 * current state from the server. The code is shown only on this phone (it is not recoverable).
 */
export default function CredentialScreen() {
  const { organizationId, name } = useLocalSearchParams<{
    organizationId: string;
    name?: string;
  }>();
  const { api } = useAuth();
  const { t } = useT();
  const credentials = useApi<StaffCredential[]>('/me/credentials/staff');
  const [stored, setStored] = useState<StoredCredential | null>(() =>
    readStoredCredential(organizationId),
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const mine = (credentials.data ?? []).filter((c) => c.organizationId === organizationId);
  const current = shownCredential(stored?.credentialId ?? null, mine);
  const known = mine.find((c) => c.status === 'active' && !current);

  const issue = async () => {
    setBusy(true);
    setError(null);
    try {
      const issued = await api.request<IssuedStaffCredential>('/me/credentials/staff', {
        method: 'POST',
        body: { organizationId },
      });
      const value = { credentialId: issued.credential.id, qr: issued.qr };
      saveStoredCredential(organizationId, value);
      setStored(value);
      credentials.reload();
    } catch (e) {
      setError(userMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const revoke = async () => {
    if (!current) return;
    setBusy(true);
    setError(null);
    try {
      await api.request(`/me/credentials/staff/${current.id}/revoke`, { method: 'POST', body: {} });
      clearStoredCredential(organizationId);
      setStored(null);
      credentials.reload();
    } catch (e) {
      setError(userMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const confirmRevoke = () =>
    Alert.alert(t.credential.revokeTitle, t.credential.revokeBody, [
      { text: t.credential.cancel, style: 'cancel' },
      { text: t.credential.revoke, style: 'destructive', onPress: () => void revoke() },
    ]);

  return (
    <Screen>
      <PageTitle title={t.credential.title} />
      {name ? <Body muted>{name}</Body> : null}
      <Body muted>{t.credential.intro}</Body>
      {error ? <Banner tone="error">{error}</Banner> : null}
      {credentials.error && !credentials.data ? (
        <LoadError onRetry={credentials.reload} loading={credentials.loading}>
          {credentials.error.userMessage}
        </LoadError>
      ) : null}

      {current && stored ? (
        <Card>
          <QrCode value={stored.qr} />
          <View style={{ gap: 6, alignItems: 'center' }}>
            <Row>
              <Badge label={t.roles[current.role]} tone="success" />
              <Badge label={t.credential.expires(current.expiresAt.slice(0, 10))} />
            </Row>
            <Heading>{current.organizationName}</Heading>
          </View>
          <Body muted>{t.credential.showIt}</Body>
          <Button
            title={t.credential.renew}
            variant="secondary"
            loading={busy}
            onPress={() => void issue()}
          />
          <Button
            title={t.credential.lost}
            variant="secondary"
            disabled={busy}
            onPress={confirmRevoke}
          />
        </Card>
      ) : credentials.data ? (
        <Card>
          <Body>{known ? t.credential.known : t.credential.none}</Body>
          <Button title={t.credential.issue} loading={busy} onPress={() => void issue()} />
        </Card>
      ) : null}
    </Screen>
  );
}
