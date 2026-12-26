import { decodeBase64 } from './cloud/protocol';

const DATA_URI = /^data:image\/(png|jpeg|jpg);base64,([A-Za-z0-9+/=\s]+)$/i;

export type PersistLogoDeps = {
  documentDir: string;
  readFile: (uri: string) => Promise<Uint8Array>;
  writeFile: (uri: string, bytes: Uint8Array) => Promise<void>;
};

/** Durable logo file. Cache uploads are deleted after save; this path is not. */
export const PERSISTED_LOGO_STEM = 'americana-gym-logo';

export function persistedLogoUri(documentDir: string, extension: 'png' | 'jpg'): string {
  const root = documentDir.endsWith('/') ? documentDir : `${documentDir}/`;
  return `${root}${PERSISTED_LOGO_STEM}.${extension}`;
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

export function isPersistedLogoUri(uri: string, documentDir: string): boolean {
  const root = documentDir.endsWith('/') ? documentDir : `${documentDir}/`;
  return uri.startsWith(`${root}${PERSISTED_LOGO_STEM}.`);
}

/**
 * Copy a prepared logo into the app document directory and return that file URI.
 * Data URIs and temp cache paths both become a durable file Image can paint.
 */
export async function persistLogoUri(uri: string, deps: PersistLogoDeps): Promise<string> {
  const trimmed = uri.trim();
  if (!trimmed) throw new Error('empty-logo');
  if (isPersistedLogoUri(trimmed, deps.documentDir)) return trimmed;

  const data = parseLogoDataUri(trimmed);
  const bytes = data?.bytes ?? (await deps.readFile(trimmed));
  if (bytes.byteLength < 24) throw new Error('empty-logo');
  const extension = data?.mime ?? logoExtensionFor(trimmed, bytes);
  const destination = persistedLogoUri(deps.documentDir, extension);
  await deps.writeFile(destination, bytes);
  return destination;
}
