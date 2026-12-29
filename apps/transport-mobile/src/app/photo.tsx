import {
  ApiError,
  AuthImage,
  Badge,
  Banner,
  Body,
  Button,
  Card,
  LoadError,
  PageTitle,
  Row,
  Screen,
  useApi,
  useAuth,
  userMessage,
} from '@vtp/mobile-core';
import { type MyDriverPhoto } from '@vtp/shared-types';
import * as ImagePicker from 'expo-image-picker';
import { useState } from 'react';
import { View } from 'react-native';
import { useT } from '@/i18n/use-t';

/**
 * The driver's photo ("Vecino verificado", ADR-053): a selfie that the company or VTP reviews
 * before the passengers of the driver's trips see it.
 */
export default function PhotoScreen() {
  const { t } = useT();
  const { api } = useAuth();
  const photo = useApi<MyDriverPhoto>('/me/driver-photo');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const shown = photo.data?.latest ?? photo.data?.approved ?? null;

  const take = async () => {
    setError(null);
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) {
      setError(t.photo.noCamera);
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
        e instanceof ApiError && e.code === 'FORBIDDEN' ? t.photo.forbidden : userMessage(e),
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen>
      <PageTitle title={t.screens.photo} />
      <Body muted>{t.photo.intro}</Body>
      {photo.error && !photo.data ? (
        <LoadError onRetry={photo.reload} loading={photo.loading}>
          {photo.error.userMessage}
        </LoadError>
      ) : null}
      {shown ? (
        <Card>
          <View style={{ alignItems: 'center', gap: 8 }}>
            <AuthImage
              path="/me/driver-photo/file"
              version={shown.id}
              size={160}
              accessibilityLabel={t.photo.yourPhoto}
            />
            <Row>
              <Badge
                label={t.photoStatus[shown.status]}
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
            <Banner tone="error">{t.photo.rejected(shown.rejectionReason ?? '')}</Banner>
          ) : null}
          {shown.status === 'pending' && photo.data?.approved ? (
            <Body muted>{t.photo.keepsOld}</Body>
          ) : null}
        </Card>
      ) : photo.data ? (
        <Body muted>{t.photo.none}</Body>
      ) : null}
      {error ? <Banner tone="error">{error}</Banner> : null}
      <Button
        title={shown ? t.photo.retake : t.photo.take}
        loading={busy}
        onPress={() => void take()}
      />
    </Screen>
  );
}
