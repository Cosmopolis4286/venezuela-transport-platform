import {
  AuthImage,
  Banner,
  Body,
  Button,
  Card,
  useAuth,
  useCurrentUser,
  userMessage,
} from '@vtp/mobile-core';
import * as ImageManipulator from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { useState } from 'react';
import { View } from 'react-native';

/** An avatar needs no more than this many pixels: a 12 MP gallery photo is ~5 MB on a weak signal. */
const PHOTO_SIDE = 720;

/** Shrinks the chosen photo to a light JPEG; if that fails the original goes as it is. */
async function lighten(asset: ImagePicker.ImagePickerAsset) {
  try {
    const resize = asset.width > PHOTO_SIDE ? [{ resize: { width: PHOTO_SIDE } }] : [];
    const out = await ImageManipulator.manipulateAsync(asset.uri, resize, {
      compress: 0.8,
      format: ImageManipulator.SaveFormat.JPEG,
    });
    return { uri: out.uri, type: 'image/jpeg' };
  } catch {
    return { uri: asset.uri, type: asset.mimeType ?? 'image/jpeg' };
  }
}

/** One authenticated profile photo shared by the passenger and transport apps and the web portal. */
export function ProfilePhotoCard() {
  const user = useCurrentUser();
  const { api, reload } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const choose = async () => {
    setError(null);
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      setError('Permite el acceso a tus fotos desde los ajustes del teléfono.');
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.75,
    });
    const asset = result.canceled ? null : result.assets[0];
    if (!asset) return;
    setBusy(true);
    try {
      const photo = await lighten(asset);
      const form = new FormData();
      form.append('file', {
        uri: photo.uri,
        name: 'profile-photo.jpg',
        type: photo.type,
      } as unknown as Blob);
      await api.request('/me/profile-photo', { method: 'PUT', form });
      await reload();
    } catch (e) {
      setError(userMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    setBusy(true);
    setError(null);
    try {
      await api.request('/me/profile-photo', { method: 'DELETE' });
      await reload();
    } catch (e) {
      setError(userMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
        {user.profilePhotoUpdatedAt ? (
          <AuthImage
            path="/me/profile-photo/file"
            version={user.profilePhotoUpdatedAt}
            size={76}
            accessibilityLabel="Foto de perfil"
          />
        ) : (
          <View
            style={{
              width: 76,
              height: 76,
              borderRadius: 38,
              backgroundColor: '#dbeafe',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Body>{(user.firstName?.[0] ?? '?').toUpperCase()}</Body>
          </View>
        )}
        <View style={{ flex: 1, gap: 4 }}>
          <Body>Foto de perfil</Body>
          <Body muted>Se comparte entre el portal y las aplicaciones VTP.</Body>
        </View>
      </View>
      {error ? <Banner tone="error">{error}</Banner> : null}
      <Button
        title={user.profilePhotoUpdatedAt ? 'Cambiar foto' : 'Elegir foto'}
        loading={busy}
        onPress={() => void choose()}
      />
      {user.profilePhotoUpdatedAt ? (
        <Button
          variant="secondary"
          title="Quitar foto"
          loading={busy}
          onPress={() => void remove()}
        />
      ) : null}
    </Card>
  );
}
