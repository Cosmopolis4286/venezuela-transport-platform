import { DOCUMENT_CONTENT_TYPES } from '@vtp/shared-types';
import * as DocumentPicker from 'expo-document-picker';
import * as ImageManipulator from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { Image } from 'react-native';

/** What `documentForm` needs from a chosen file or a photo just taken. */
export type UploadAsset = Pick<DocumentPicker.DocumentPickerAsset, 'uri' | 'name' | 'mimeType'> & {
  file?: File;
};

/** Photos are sent no wider than this: legible for a reviewer, light on a weak signal. */
export const MAX_PHOTO_SIDE = 1800;

/** Width and height scaled down to fit `max` on the longer side; never scaled up. */
export function fitWithin(width: number, height: number, max = MAX_PHOTO_SIDE) {
  const longest = Math.max(width, height);
  if (!(longest > max)) return { width, height, resized: false };
  const scale = max / longest;
  return {
    width: Math.round(width * scale),
    height: Math.round(height * scale),
    resized: true,
  };
}

/** Lets the user choose a photo or PDF. Returns null if they cancel. */
export async function pickDocument(): Promise<UploadAsset | null> {
  const result = await DocumentPicker.getDocumentAsync({
    type: [...DOCUMENT_CONTENT_TYPES],
    copyToCacheDirectory: true,
    multiple: false,
  });
  const asset = result.canceled ? null : (result.assets[0] ?? null);
  return asset ? lighten(asset) : null;
}

/** Why the camera could not be used, or the photo taken (null if they cancel). */
export type CaptureResult =
  { status: 'photo'; asset: UploadAsset } | { status: 'cancelled' } | { status: 'denied' };

/** Takes a photo of a document with the back camera (the reviewer needs it legible). */
export async function captureDocument(): Promise<CaptureResult> {
  const permission = await ImagePicker.requestCameraPermissionsAsync();
  if (!permission.granted) return { status: 'denied' };
  const result = await ImagePicker.launchCameraAsync({
    mediaTypes: 'images',
    cameraType: ImagePicker.CameraType.back,
    quality: 0.85,
  });
  const picked = result.canceled ? null : result.assets[0];
  if (!picked) return { status: 'cancelled' };
  const asset = await lighten({
    uri: picked.uri,
    name: 'documento.jpg',
    mimeType: picked.mimeType ?? 'image/jpeg',
  });
  return { status: 'photo', asset };
}

/**
 * Shrinks big photos (phones take 12 MP+ pictures: ~5 MB on a weak signal) and turns them into
 * JPEG. PDFs and anything that fails to shrink go as they are: the API checks the real type.
 */
async function lighten<T extends UploadAsset>(asset: T): Promise<T | UploadAsset> {
  if (!asset.mimeType?.startsWith('image/') || asset.file) return asset;
  try {
    const size = await new Promise<{ width: number; height: number }>((resolve, reject) =>
      Image.getSize(asset.uri, (width, height) => resolve({ width, height }), reject),
    );
    const fit = fitWithin(size.width, size.height);
    if (!fit.resized && asset.mimeType === 'image/jpeg') return asset;
    const out = await ImageManipulator.manipulateAsync(
      asset.uri,
      fit.resized ? [{ resize: { width: fit.width, height: fit.height } }] : [],
      { compress: 0.8, format: ImageManipulator.SaveFormat.JPEG },
    );
    return {
      uri: out.uri,
      name: asset.name.replace(/\.[^.]+$/, '') + '.jpg',
      mimeType: 'image/jpeg',
    };
  } catch {
    return asset;
  }
}

/**
 * Multipart body for `PUT /me/application/documents/:kind`. The API checks the real type
 * from the file's content, so the declared MIME type is only a hint.
 */
export function documentForm(asset: UploadAsset, expiresOn: string | undefined): FormData {
  const form = new FormData();
  if (asset.file) {
    // Browser preview: the picker returns a real File.
    form.append('file', asset.file, asset.name);
  } else {
    // React Native's FormData uploads a local file from { uri, name, type }.
    const file = {
      uri: asset.uri,
      name: asset.name,
      type: asset.mimeType ?? 'application/octet-stream',
    };
    form.append('file', file as unknown as Blob);
  }
  if (expiresOn) form.append('expiresOn', expiresOn);
  return form;
}
