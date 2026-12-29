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
import {
  ORGANIZATION_ROLE_LABELS,
  type IssuedStaffCredential,
  type StaffCredential,
} from '@vtp/shared-types';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, View } from 'react-native';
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
    Alert.alert(
      'Desactivar credencial',
      'El código deja de valer de inmediato. Puedes sacar otro cuando quieras.',
      [
        { text: 'Cancelar', style: 'cancel' },
        { text: 'Desactivar', style: 'destructive', onPress: () => void revoke() },
      ],
    );

  return (
    <Screen>
      <PageTitle title="Mi credencial" />
      {name ? <Body muted>{name}</Body> : null}
      <Body muted>
        Es un código para que tu empresa, un supervisor o un inspector comprueben que trabajas aquí.
        No contiene tus datos y no da permisos: quien lo lee ve tu nombre, tu rol y si sigues
        vigente.
      </Body>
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
              <Badge label={ORGANIZATION_ROLE_LABELS[current.role]} tone="success" />
              <Badge label={`Vence ${current.expiresAt.slice(0, 10)}`} />
            </Row>
            <Heading>{current.organizationName}</Heading>
          </View>
          <Body muted>Muéstralo cuando te lo pidan. No lo compartas por fotos ni mensajes.</Body>
          <Button
            title="Renovar código"
            variant="secondary"
            loading={busy}
            onPress={() => void issue()}
          />
          <Button
            title="Perdí mi teléfono / desactivar"
            variant="secondary"
            disabled={busy}
            onPress={confirmRevoke}
          />
        </Card>
      ) : credentials.data ? (
        <Card>
          <Body>
            {known
              ? 'Tienes una credencial activa pero no está en este teléfono (el código no se puede recuperar). Saca una nueva: la anterior dejará de valer.'
              : 'Todavía no tienes credencial en este teléfono.'}
          </Body>
          <Button title="Sacar mi credencial" loading={busy} onPress={() => void issue()} />
        </Card>
      ) : null}
    </Screen>
  );
}
