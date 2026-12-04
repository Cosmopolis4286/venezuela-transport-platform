import {
  ApiError,
  AuthImage,
  Badge,
  Banner,
  Body,
  Button,
  Card,
  Heading,
  Row,
  Screen,
  useApi,
  useAuth,
  userMessage,
} from '@vtp/mobile-core';
import { DRIVER_PHOTO_STATUS_LABELS, type MyDriverPhoto } from '@vtp/shared-types';
import * as ImagePicker from 'expo-image-picker';
import { useState } from 'react';
import { View } from 'react-native';

/**
 * The driver's photo ("Vecino verificado", ADR-053): a selfie that the company or VTP reviews
 * before the passengers of the driver's trips see it.
 */
export default function PhotoScreen() {
  const { api } = useAuth();
  const photo = useApi<MyDriverPhoto>('/me/driver-photo');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const shown = photo.data?.latest ?? photo.data?.approved ?? null;

  const take = async () => {
    setError(null);
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) {
      setError('Sin permiso para usar la cámara. Actívalo en los ajustes del teléfono.');
      return;
    }
    const result = await ImagePicker.launchCameraAsync({
      mediaTypes: 'images',
      cameraType: ImagePicker.CameraType.front,
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.6,
    });
    const asset = result.canceled ? null : result.assets[0];
    if (!asset) return;
    setBusy(true);
    try {
      const form = new FormData();
      // React Native's FormData uploads a local file from { uri, name, type }; the API checks the
      // real type from the content.
      const file = { uri: asset.uri, name: 'foto.jpg', type: asset.mimeType ?? 'image/jpeg' };
      form.append('file', file as unknown as Blob);
      photo.mutate(await api.request<MyDriverPhoto>('/me/driver-photo', { method: 'PUT', form }));
    } catch (e) {
      setError(
        e instanceof ApiError && e.code === 'FORBIDDEN'
          ? 'Solo los conductores de una empresa o de VTP envían su foto.'
          : userMessage(e),
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen>
      <Heading>Mi foto</Heading>
      <Body muted>
        Tus pasajeros ven tu foto, tu nombre y la placa antes de subir: les da confianza. Tómatela
        de frente, con buena luz, sin lentes oscuros ni gorra. La revisa tu empresa (o VTP) antes de
        que la vean.
      </Body>
      {photo.error && !photo.data ? <Banner tone="error">{photo.error.userMessage}</Banner> : null}
      {shown ? (
        <Card>
          <View style={{ alignItems: 'center', gap: 8 }}>
            <AuthImage
              path="/me/driver-photo/file"
              version={shown.id}
              size={160}
              accessibilityLabel="Tu foto"
            />
            <Row>
              <Badge
                label={DRIVER_PHOTO_STATUS_LABELS[shown.status]}
                tone={
                  shown.status === 'approved'
                    ? 'success'
                    : shown.status === 'rejected'
                      ? 'danger'
                      : 'warning'
                }
              />
            </Row>
          </View>
          {shown.status === 'rejected' ? (
            <Banner tone="error">No la aprobaron: {shown.rejectionReason}. Tómate otra.</Banner>
          ) : null}
          {shown.status === 'pending' && photo.data?.approved ? (
            <Body muted>Mientras la revisan, tus pasajeros siguen viendo la anterior.</Body>
          ) : null}
        </Card>
      ) : photo.data ? (
        <Body muted>Todavía no tienes foto.</Body>
      ) : null}
      {error ? <Banner tone="error">{error}</Banner> : null}
      <Button
        title={shown ? 'Tomarme otra foto' : 'Tomarme la foto'}
        loading={busy}
        onPress={() => void take()}
      />
    </Screen>
  );
}
