import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { fitPhoto, type FittedPhoto } from './photo-fit';

/**
 * Turns a photo picked on the phone (JPEG, PNG, HEIC…) into a light JPEG that fits what the API
 * takes. The image is decoded already reduced, so a large photo never fills the phone's memory.
 * Null when it cannot be made small enough.
 */
export function prepareEvidencePhoto(uri: string): Promise<FittedPhoto | null> {
  return fitPhoto(
    async ({ maxSide, quality }) => {
      const context = ImageManipulator.manipulate(uri, { maxWidth: maxSide, maxHeight: maxSide });
      const image = await context.renderAsync();
      const saved = await image.saveAsync({ format: SaveFormat.JPEG, compress: quality });
      return saved.uri;
    },
    async (resultUri) => (await (await fetch(resultUri)).blob()).size,
  );
}
