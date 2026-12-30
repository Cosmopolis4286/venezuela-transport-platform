import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { useState, type ReactNode } from 'react';
import { Pressable, View } from 'react-native';
import { useAuth, useCurrentUser } from '../auth/auth-context';
import { useI18n } from '../i18n/i18n-context';
import { prepareEvidencePhoto } from '../media/evidence-photo';
import { userMessage } from '../api/errors';
import { AuthImage } from './auth-image';
import { Banner, Button } from './components';
import { spacing, useColors } from './theme';
import { Text } from './text';

const SIDE = 104;

/**
 * The person at the top of their account: the profile photo (tap it to change it), their name and
 * what goes under it. One photo shared by both apps and the portal; only its owner sees it.
 * The library picker of the phone needs no permission, so none is asked for (asking failed on
 * Android 13+ and on an app without the photo-library text).
 */
export function ProfilePhotoCard({
  name,
  subtitle,
  children,
}: {
  name: string;
  subtitle?: string | null;
  /** Extra lines under the buttons (e.g. where the photo passengers see is). */
  children?: ReactNode;
}) {
  const user = useCurrentUser();
  const { api, reload } = useAuth();
  const { core } = useI18n();
  const t = core.profilePhoto;
  const colors = useColors();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [broken, setBroken] = useState(false);
  const hasPhoto = Boolean(user.profilePhotoUpdatedAt) && !broken;
  const letters = name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w.charAt(0).toUpperCase())
    .join('');

  const choose = async () => {
    setError(null);
    setDone(null);
    let asset: ImagePicker.ImagePickerAsset | null = null;
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.8,
      });
      asset = result.canceled ? null : (result.assets[0] ?? null);
    } catch {
      setError(t.failed);
      return;
    }
    if (!asset) return;
    setBusy(true);
    try {
      const fitted = await prepareEvidencePhoto(asset.uri);
      if (!fitted) {
        setError(t.unreadable);
        return;
      }
      const form = new FormData();
      form.append('file', {
        uri: fitted.uri,
        name: 'profile-photo.jpg',
        type: 'image/jpeg',
      } as unknown as Blob);
      await api.request('/me/profile-photo', { method: 'PUT', form });
      setBroken(false);
      await reload();
      setDone(t.saved);
    } catch (e) {
      setError(userMessage(e) || t.tryAgain);
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    setBusy(true);
    setError(null);
    setDone(null);
    try {
      await api.request('/me/profile-photo', { method: 'DELETE' });
      await reload();
      setDone(t.removed);
    } catch (e) {
      setError(userMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={{ alignItems: 'center', gap: spacing.md }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={hasPhoto ? t.change : t.choose}
        disabled={busy}
        onPress={() => void choose()}
        style={{ opacity: busy ? 0.6 : 1 }}
      >
        {hasPhoto ? (
          <AuthImage
            path="/me/profile-photo/file"
            version={user.profilePhotoUpdatedAt ?? undefined}
            size={SIDE}
            accessibilityLabel={t.label}
            onError={() => setBroken(true)}
          />
        ) : (
          <View
            style={{
              width: SIDE,
              height: SIDE,
              borderRadius: SIDE / 2,
              backgroundColor: colors.primary,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Text style={{ color: colors.primaryText, fontSize: 36, fontWeight: '800' }}>
              {letters || '?'}
            </Text>
          </View>
        )}
        <View
          style={{
            position: 'absolute',
            right: 0,
            bottom: 0,
            width: 34,
            height: 34,
            borderRadius: 17,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: colors.brand,
            borderWidth: 3,
            borderColor: colors.background,
          }}
        >
          <Ionicons
            name={busy ? 'cloud-upload-outline' : 'camera'}
            size={17}
            color={colors.brandText}
            accessibilityElementsHidden
          />
        </View>
      </Pressable>
      <View style={{ alignItems: 'center', gap: 2 }}>
        <Text style={{ color: colors.text, fontSize: 22, fontWeight: '800', textAlign: 'center' }}>
          {name}
        </Text>
        {subtitle ? (
          <Text style={{ color: colors.muted, textAlign: 'center' }}>{subtitle}</Text>
        ) : null}
        <Text style={{ color: colors.faint, fontSize: 12, textAlign: 'center' }}>
          {busy ? t.saving : t.private}
        </Text>
      </View>
      {error ? <Banner tone="error">{error}</Banner> : null}
      {done ? <Banner tone="success">{done}</Banner> : null}
      <View style={{ flexDirection: 'row', gap: spacing.sm, alignSelf: 'stretch' }}>
        <View style={{ flex: 1 }}>
          <Button
            variant="secondary"
            icon="image-outline"
            title={hasPhoto ? t.change : t.choose}
            loading={busy}
            onPress={() => void choose()}
          />
        </View>
        {user.profilePhotoUpdatedAt ? (
          <View style={{ flex: 1 }}>
            <Button
              variant="outline"
              icon="trash-outline"
              title={t.remove}
              disabled={busy}
              onPress={() => void remove()}
            />
          </View>
        ) : null}
      </View>
      {children}
    </View>
  );
}
