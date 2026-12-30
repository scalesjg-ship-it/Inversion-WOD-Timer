import { decodeBase64 } from './cloud/protocol';

const DATA_URI = /^data:image\/(png|jpeg|jpg);base64,([A-Za-z0-9+/=\s]+)$/i;

export type PersistLogoDeps = {
  documentDir: string;
  readFile: (uri: string) => Promise<Uint8Array>;
  writeFile: (uri: string, bytes: Uint8Array) => Promise<void>;
};

/** Durable logo file. Cache uploads are deleted after save; this path is not. */
export const PERSISTED_LOGO_STEM = 'americana-gym-logo';

export function persistedLogoUri(documentDir: string, extension: 'png' | 'jpg', version?: number): string {
  const root = documentDir.endsWith('/') ? documentDir : `${documentDir}/`;
  const suffix = version == null ? '' : `-${version}`;
  return `${root}${PERSISTED_LOGO_STEM}${suffix}.${extension}`;
}

export function logoExtensionFor(uri: string, bytes?: Uint8Array): 'png' | 'jpg' {
  if (bytes && bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
    return 'png';
  }
  if (/\.png(?:$|\?)/i.test(uri) || uri.startsWith('data:image/png')) return 'png';
  return 'jpg';
}

export function parseLogoDataUri(uri: string): { mime: 'png' | 'jpg'; bytes: Uint8Array } | null {
  const match = DATA_URI.exec(uri.trim());
  if (!match) return null;
  const bytes = decodeBase64((match[2] ?? '').replace(/\s+/g, ''));
  if (!bytes || bytes.byteLength < 24) return null;
  return { mime: match[1]?.toLowerCase() === 'png' ? 'png' : 'jpg', bytes };
}

function isImageBytes(bytes: Uint8Array): boolean {
  const png = bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47;
  const jpeg = bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  return png || jpeg;
}

function asciiOf(bytes: Uint8Array): string | null {
  let text = '';
  for (const byte of bytes) {
    if (byte > 0x7f) return null;
    text += String.fromCharCode(byte);
  }
  return text;
}

/**
 * Vega builds before the binary-write fix saved logos through the Vega
 * expo-file-system port, which base64-encodes `base64` writes. Those files hold
 * base64 text (once or twice encoded) instead of image bytes, so the logo never
 * paints. Decode that text back to the image. Returns null when `bytes` is
 * already an image or is not recoverable base64 text.
 */
export function recoverTextEncodedImage(bytes: Uint8Array): Uint8Array | null {
  if (bytes.byteLength < 24 || isImageBytes(bytes)) return null;
  let text = asciiOf(bytes);
  for (let round = 0; round < 2 && text != null; round += 1) {
    const compact = text.replace(/\s+/g, '');
    if (compact.length < 32 || !/^[A-Za-z0-9+/]+={0,2}$/.test(compact)) return null;
    const decoded = decodeBase64(compact);
    if (!decoded) return null;
    if (isImageBytes(decoded)) return decoded;
    text = asciiOf(decoded);
  }
  return null;
}

export function isPersistedLogoUri(uri: string, documentDir: string): boolean {
  const root = documentDir.endsWith('/') ? documentDir : `${documentDir}/`;
  return uri.startsWith(`${root}${PERSISTED_LOGO_STEM}.`) || uri.startsWith(`${root}${PERSISTED_LOGO_STEM}-`);
}

/**
 * Copy a prepared logo into the app document directory and return that file URI.
 * Data URIs and temp cache paths both become a durable file Image can paint.
 */
export async function persistLogoUri(uri: string, deps: PersistLogoDeps): Promise<string> {
  const trimmed = uri.trim();
  if (!trimmed) throw new Error('empty-logo');
  if (isPersistedLogoUri(trimmed, deps.documentDir)) {
    try {
      const saved = await deps.readFile(trimmed);
      const recovered = recoverTextEncodedImage(saved);
      if (recovered) await deps.writeFile(trimmed, recovered);
    } catch {
      // Keep the saved URI; a failed repair must not drop the logo.
    }
    return trimmed;
  }

  const data = parseLogoDataUri(trimmed);
  const bytes = data?.bytes ?? (await deps.readFile(trimmed));
  if (bytes.byteLength < 24) throw new Error('empty-logo');
  const extension = data?.mime ?? logoExtensionFor(trimmed, bytes);
  // A new file name each save. React Native Image caches by URI, so overwriting
  // americana-gym-logo.png left the previous (or failed) image on screen on Vega.
  const destination = persistedLogoUri(deps.documentDir, extension, Date.now());
  await deps.writeFile(destination, bytes);
  return destination;
}
