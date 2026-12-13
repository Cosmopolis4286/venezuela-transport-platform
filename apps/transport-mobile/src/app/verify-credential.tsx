import {
  ApiError,
  Badge,
  Banner,
  Body,
  Button,
  Card,
  Heading,
  Hero,
  Row,
  Screen,
  Subheading,
  useAuth,
  userMessage,
  useColors,
} from '@vtp/mobile-core';
import { ORGANIZATION_ROLE_LABELS, type StaffCredentialVerification } from '@vtp/shared-types';
import { CameraView, useCameraPermissions, type BarcodeScanningResult } from 'expo-camera';
import { useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { View } from 'react-native';
import { qrKind, staffVerdict } from '@/lib/staff-credential';

const REPEAT_MS = 4000;

/**
 * Checks a colleague's staff QR (ADR-087). Needs signal: the answer always comes from the server
 * (membership, organization and identity check), and each reading is recorded. It does not read
 * tickets, and reading a code never gives anyone a permission.
 */
export default function VerifyCredentialScreen() {
  const { organizationId, name } = useLocalSearchParams<{
    organizationId: string;
    name?: string;
  }>();
  const { api } = useAuth();
  const colors = useColors();
  const [permission, requestPermission] = useCameraPermissions();
  const [result, setResult] = useState<StaffCredentialVerification | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const last = useRef<{ data: string; at: number } | null>(null);

  const onScanned = async ({ data }: BarcodeScanningResult) => {
    const now = Date.now();
    if (
      busy ||
      result ||
      error ||
      (last.current?.data === data && now - last.current.at < REPEAT_MS)
    ) {
      return;
    }
    last.current = { data, at: now };
    const kind = qrKind(data);
    if (kind === 'ticket') {
      setError('Ese es el código de un boleto. Para boletos usa «Validar boletos».');
      return;
    }
    if (kind === 'other') {
      setError('Ese código no es una credencial de VTP.');
      return;
    }
    setBusy(true);
    try {
      setResult(
        await api.request<StaffCredentialVerification>(
          `/organizations/${organizationId}/credentials/staff/verify`,
          { method: 'POST', body: { qr: data } },
        ),
      );
    } catch (e) {
      setError(
        e instanceof ApiError && e.status === 404
          ? 'Esta credencial no es de esta organización o no existe.'
          : userMessage(e),
      );
    } finally {
      setBusy(false);
    }
  };

  const next = () => {
    setResult(null);
    setError(null);
  };
  const verdict = result ? staffVerdict(result.result) : null;

  return (
    <Screen>
      <Hero title="Verificar credencial" />
      {name ? <Body muted>{name}</Body> : null}
      {result && verdict ? (
        <>
          <Banner tone={verdict.tone}>
            {verdict.title}
            {`\n${verdict.detail}`}
          </Banner>
          <Card>
            <Row>
              <Badge label={ORGANIZATION_ROLE_LABELS[result.role]} />
              <Badge
                label={result.hasApprovedPhoto ? 'Con foto aprobada' : 'Sin foto'}
                tone={result.hasApprovedPhoto ? 'success' : 'neutral'}
              />
            </Row>
            <Heading>{result.fullName}</Heading>
            <Body muted>{result.organizationName}</Body>
            <Body muted>Vence {result.expiresAt.slice(0, 10)}</Body>
          </Card>
          <Button title="Verificar otra" onPress={next} />
        </>
      ) : error ? (
        <>
          <Banner tone="error">{error}</Banner>
          <Button title="Intentar de nuevo" onPress={next} />
        </>
      ) : (
        <>
          <Subheading>Escanea el QR de la credencial</Subheading>
          {!permission ? null : permission.granted ? (
            <View
              style={{
                height: 320,
                borderRadius: 12,
                overflow: 'hidden',
                backgroundColor: colors.surface,
              }}
            >
              <CameraView
                style={{ flex: 1 }}
                facing="back"
                barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
                onBarcodeScanned={(r) => void onScanned(r)}
              />
            </View>
          ) : (
            <Card>
              <Body>Para leer credenciales, la app necesita usar la cámara.</Body>
              {permission.canAskAgain ? (
                <Button title="Permitir cámara" onPress={() => void requestPermission()} />
              ) : (
                <Body muted>
                  Activa el permiso de cámara para VTP Transportistas en los ajustes del teléfono.
                </Body>
              )}
            </Card>
          )}
          {busy ? <Body muted>Verificando…</Body> : null}
        </>
      )}
    </Screen>
  );
}
