import { tokensEqual } from '../lan/token';

import {
  decodeBase64,
  imageKindForCloud,
  LOGO_CLOUD_MAX_BYTES,
  type LogoCloudKind,
  type LogoMeta,
} from './protocol';

export interface LogoAssembly {
  meta: LogoMeta;
  parts: (string | null)[];
}

export function startAssembly(meta: LogoMeta): LogoAssembly {
  return { meta, parts: Array.from({ length: meta.chunks }, () => null) };
}

export function takeChunk(assembly: LogoAssembly, token: string, index: number, data: string): boolean {
  if (!tokensEqual(assembly.meta.token, token)) return false;
  if (index < 0 || index >= assembly.parts.length) return false;
  assembly.parts[index] = data;
  return true;
}

export function finishAssembly(assembly: LogoAssembly): { bytes: Uint8Array; kind: LogoCloudKind } | { error: string } {
  if (assembly.parts.some((part) => part == null)) return { error: 'The photo did not finish sending. Try again.' };
  const decoded = decodeBase64(assembly.parts.join(''));
  if (!decoded) return { error: 'That photo could not be read. Send a JPEG or PNG.' };
  if (decoded.byteLength !== assembly.meta.bytes || decoded.byteLength > LOGO_CLOUD_MAX_BYTES) {
    return { error: 'That photo is too large. Choose a smaller JPEG or PNG.' };
  }
  const kind = imageKindForCloud(decoded);
  if (!kind || kind !== assembly.meta.mime) return { error: 'Send a JPEG or PNG photo.' };
  return { bytes: decoded, kind };
}
