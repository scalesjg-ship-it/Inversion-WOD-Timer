import { sniffImage, type ImageKind } from '../lan/upload';
import { isPairingToken } from '../lan/token';

/** Bytes in one Realtime chunk after base64. Keeps each broadcast well under typical limits. */
export const LOGO_CHUNK_CHARS = 1800;
export const LOGO_CLOUD_MAX_BYTES = 900_000;
export const LOGO_CLOUD_MAX_CHUNKS = 600;

export type LogoCloudKind = 'jpeg' | 'png';

export interface LogoHello {
  kind: 'logo-hello';
  token: string;
}

export interface LogoReady {
  kind: 'logo-ready';
  gymName: string;
}

export interface LogoMeta {
  kind: 'logo-meta';
  token: string;
  gymName: string;
  mime: LogoCloudKind;
  bytes: number;
  chunks: number;
}

export interface LogoChunk {
  kind: 'logo-chunk';
  token: string;
  index: number;
  data: string;
}

export interface LogoDone {
  kind: 'logo-done';
  token: string;
}

export interface LogoAck {
  kind: 'logo-ack';
  ok: boolean;
  message: string;
}

export type LogoCloudMessage = LogoHello | LogoReady | LogoMeta | LogoChunk | LogoDone | LogoAck;

export function logoCloudChannel(token: string): string {
  return `americana-logo-${token}`;
}

export function logoUploadPageUrl(input: {
  origin: string;
  token: string;
  supabaseUrl: string;
  anonKey: string;
}): string | null {
  const origin = input.origin.trim().replace(/\/$/, '');
  if (!origin.startsWith('https://') || origin.includes(' ')) return null;
  if (!isPairingToken(input.token)) return null;
  const url = input.supabaseUrl.trim().replace(/\/$/, '');
  const key = input.anonKey.trim();
  if (!url.startsWith('https://') || key.length < 20) return null;
  const params = [
    `t=${encodeURIComponent(input.token)}`,
    `u=${encodeURIComponent(url)}`,
    `k=${encodeURIComponent(key)}`,
  ];
  return `${origin}/logo.html?${params.join('&')}`;
}

export function readLogoCloudMessage(value: unknown): LogoCloudMessage | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  switch (record.kind) {
    case 'logo-hello':
      return typeof record.token === 'string' && isPairingToken(record.token) ? { kind: 'logo-hello', token: record.token } : null;
    case 'logo-ready':
      return typeof record.gymName === 'string' ? { kind: 'logo-ready', gymName: record.gymName.slice(0, 48) } : null;
    case 'logo-meta': {
      if (typeof record.token !== 'string' || !isPairingToken(record.token)) return null;
      if (record.mime !== 'jpeg' && record.mime !== 'png') return null;
      if (typeof record.bytes !== 'number' || !Number.isInteger(record.bytes) || record.bytes < 24 || record.bytes > LOGO_CLOUD_MAX_BYTES) {
        return null;
      }
      if (typeof record.chunks !== 'number' || !Number.isInteger(record.chunks) || record.chunks < 1 || record.chunks > LOGO_CLOUD_MAX_CHUNKS) {
        return null;
      }
      const gymName = typeof record.gymName === 'string' ? record.gymName.trim().slice(0, 48) : '';
      return {
        kind: 'logo-meta',
        token: record.token,
        gymName,
        mime: record.mime,
        bytes: record.bytes,
        chunks: record.chunks,
      };
    }
    case 'logo-chunk':
      if (typeof record.token !== 'string' || !isPairingToken(record.token)) return null;
      if (typeof record.index !== 'number' || !Number.isInteger(record.index) || record.index < 0) return null;
      if (typeof record.data !== 'string' || record.data.length < 1 || record.data.length > LOGO_CHUNK_CHARS + 8) return null;
      if (!/^[A-Za-z0-9+/=]+$/.test(record.data)) return null;
      return { kind: 'logo-chunk', token: record.token, index: record.index, data: record.data };
    case 'logo-done':
      return typeof record.token === 'string' && isPairingToken(record.token) ? { kind: 'logo-done', token: record.token } : null;
    case 'logo-ack':
      return typeof record.ok === 'boolean' && typeof record.message === 'string'
        ? { kind: 'logo-ack', ok: record.ok, message: record.message.slice(0, 160) }
        : null;
    default:
      return null;
  }
}

export function splitBase64(data: string, size = LOGO_CHUNK_CHARS): string[] {
  const chunks: string[] = [];
  for (let index = 0; index < data.length; index += size) chunks.push(data.slice(index, index + size));
  return chunks;
}

export function decodeBase64(data: string): Uint8Array | null {
  try {
    const binary = globalThis.atob(data);
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
    return bytes;
  } catch {
    return null;
  }
}

export function encodeBase64(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return globalThis.btoa(binary);
}

export function imageKindForCloud(bytes: Uint8Array): LogoCloudKind | null {
  const kind: ImageKind | null = sniffImage(bytes);
  if (kind === 'jpeg' || kind === 'png') return kind;
  return null;
}

export function logoUploadOriginFromExtra(extra: unknown): string | null {
  if (!extra || typeof extra !== 'object') return null;
  const value = (extra as { logoUploadOrigin?: unknown }).logoUploadOrigin;
  if (typeof value !== 'string') return null;
  const origin = value.trim().replace(/\/$/, '');
  if (!origin.startsWith('https://') || origin.includes('$(') || origin.includes(' ')) return null;
  return origin;
}
