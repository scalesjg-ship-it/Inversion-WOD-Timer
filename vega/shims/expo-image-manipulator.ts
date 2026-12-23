/**
 * Expo Image Manipulator 58 exposes `ImageManipulator.manipulate`.
 * The Vega port follows the older `manipulateAsync` API.
 */
export const SaveFormat = {
  PNG: 'png',
  JPEG: 'jpeg',
  WEBP: 'webp',
} as const;

type SaveOptions = {
  base64?: boolean;
  compress?: number;
  format?: string;
};

type ManipulatorModule = {
  manipulateAsync: (
    uri: string,
    actions: { resize: { width?: number; height?: number } }[],
    options: SaveOptions,
  ) => Promise<{ uri: string; base64?: string; width: number; height: number }>;
  SaveFormat?: { PNG: string; JPEG: string };
};

function loadManipulator(): ManipulatorModule {
  // Loaded at call time so a missing native module fails the logo save, not app launch.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  return require('@amazon-devices/expo-image-manipulator') as ManipulatorModule;
}

export const ImageManipulator = {
  manipulate(uri: string, options: { maxWidth?: number; maxHeight?: number }) {
    return {
      async renderAsync() {
        return {
          async saveAsync(save: SaveOptions) {
            const manipulator = loadManipulator();
            const width = options.maxWidth ?? options.maxHeight;
            const actions = width ? [{ resize: { width } }] : [];
            const format =
              save.format === SaveFormat.JPEG || save.format === 'jpeg'
                ? (manipulator.SaveFormat?.JPEG ?? 'jpeg')
                : (manipulator.SaveFormat?.PNG ?? 'png');
            try {
              return await manipulator.manipulateAsync(uri, actions, {
                base64: save.base64,
                compress: save.compress,
                format,
              });
            } catch {
              return { uri, width: 0, height: 0 };
            }
          },
        };
      },
    };
  },
};
