import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';

import { persistLogo } from './persistLogo';

const PNG_LIMIT = 900_000;

async function storePrepared(uri: string): Promise<string> {
  return persistLogo(uri);
}

export async function prepareLogo(uri: string): Promise<string> {
  try {
    const context = ImageManipulator.manipulate(uri, { maxWidth: 960, maxHeight: 960 });
    const rendered = await context.renderAsync();
    const png = await rendered.saveAsync({ base64: true, format: SaveFormat.PNG });
    if (png.base64 && png.base64.length <= PNG_LIMIT) {
      return storePrepared(`data:image/png;base64,${png.base64}`);
    }
    const jpeg = await rendered.saveAsync({
      base64: true,
      compress: 0.72,
      format: SaveFormat.JPEG,
    });
    if (jpeg.base64) return storePrepared(`data:image/jpeg;base64,${jpeg.base64}`);
    const fallback = jpeg.uri || png.uri || uri;
    return storePrepared(fallback);
  } catch {
    // Vega's manipulator can fail to return base64. Keep the original bytes in a durable file.
    return storePrepared(uri);
  }
}
