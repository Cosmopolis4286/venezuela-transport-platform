import { useEffect, useState } from 'react';
import { Image, type ImageStyle, type StyleProp } from 'react-native';
import { useAuth } from '../auth/auth-context';

/**
 * An image the API only gives to the signed-in person (e.g. a driver's photo, ADR-053): loaded
 * with the session's token, never through a public link. Change `version` to load it again.
 */
export function AuthImage({
  path,
  size,
  accessibilityLabel,
  version,
  style,
  onError,
}: {
  path: string;
  size: number;
  accessibilityLabel: string;
  version?: string;
  style?: StyleProp<ImageStyle>;
  /** The image could not be loaded (no signal, or it is gone): show something else. */
  onError?: () => void;
}) {
  const { api } = useAuth();
  const [source, setSource] = useState<{ uri: string; headers?: Record<string, string> } | null>(
    null,
  );
  useEffect(() => {
    let live = true;
    void api.accessToken().then((token) => {
      if (!live) return;
      const uri = api.url(version ? `${path}?v=${encodeURIComponent(version)}` : path);
      setSource({ uri, headers: token ? { Authorization: `Bearer ${token}` } : undefined });
    });
    return () => {
      live = false;
    };
  }, [api, path, version]);
  if (!source) return null;
  return (
    <Image
      accessibilityLabel={accessibilityLabel}
      source={source}
      onError={onError}
      style={[{ width: size, height: size, borderRadius: size / 2 }, style]}
    />
  );
}
