import { File, Paths } from 'expo-file-system';

import {
  logoExtensionFor,
  parseLogoDataUri,
  persistLogoUri,
} from './persistLogoCore';

export {
  isPersistedLogoUri,
  logoExtensionFor,
  parseLogoDataUri,
  persistLogoUri,
  persistedLogoUri,
  PERSISTED_LOGO_STEM,
} from './persistLogoCore';

function documentDirUri(): string {
  const document = Paths.document as unknown;
  if (typeof document === 'string' && document.length > 0) return document;
  if (document && typeof document === 'object' && 'uri' in document && typeof document.uri === 'string') {
    return document.uri;
  }
  throw new Error('no-document-dir');
}

async function readFileBytes(uri: string): Promise<Uint8Array> {
  const file = new File(uri);
  if (typeof file.bytes === 'function') return file.bytes();
  throw new Error('unreadable-logo');
}

async function writeFileBytes(uri: string, bytes: Uint8Array): Promise<void> {
  const file = new File(uri);
  file.create({ overwrite: true });
  await file.write(bytes);
}

/** Persist a prepared logo with the device file system. */
export async function persistLogo(uri: string): Promise<string> {
  return persistLogoUri(uri, {
    documentDir: documentDirUri(),
    readFile: readFileBytes,
    writeFile: writeFileBytes,
  });
}

/** Read logo bytes from a data URI or a local file, for sending to a TV. */
export async function readLogoBytes(uri: string | null): Promise<{ bytes: Uint8Array; mime: 'jpeg' | 'png' } | null> {
  if (!uri) return null;
  const data = parseLogoDataUri(uri);
  if (data) return { bytes: data.bytes, mime: data.mime === 'png' ? 'png' : 'jpeg' };
  try {
    const bytes = await readFileBytes(uri);
    if (bytes.byteLength < 24) return null;
    return { bytes, mime: logoExtensionFor(uri, bytes) === 'png' ? 'png' : 'jpeg' };
  } catch {
    return null;
  }
}
