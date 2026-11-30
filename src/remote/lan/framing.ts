/**
 * Newline-delimited JSON over a TCP socket, the same framing the Apple TV 4K
 * watch link uses. Lines are split on the byte 0x0A before UTF-8 decoding, so a
 * multi-byte character cut across two TCP reads is never mangled.
 */

import { decodeUtf8, encodeUtf8 } from '../../branding/lan/bytes';
import { REMOTE_MAX_BYTES } from '../protocol';

/** One LAN frame is a signed envelope around a protocol line, so it is larger than the line. */
export const LAN_FRAME_MAX_BYTES = REMOTE_MAX_BYTES * 2;

export class LineDecoder {
  private buffer = new Uint8Array(0);
  /** True after a peer sent a line over the limit. The socket should be dropped. */
  overflowed = false;

  push(chunk: Uint8Array | string): unknown[] {
    const bytes = typeof chunk === 'string' ? encodeUtf8(chunk) : chunk;
    const merged = new Uint8Array(this.buffer.length + bytes.length);
    merged.set(this.buffer);
    merged.set(bytes, this.buffer.length);
    const out: unknown[] = [];
    let start = 0;
    for (let index = 0; index < merged.length; index += 1) {
      if (merged[index] !== 0x0a) continue;
      const line = merged.subarray(start, index);
      start = index + 1;
      if (line.length === 0 || line.length > LAN_FRAME_MAX_BYTES) continue;
      const parsed = parseLine(decodeUtf8(line));
      if (parsed !== undefined) out.push(parsed);
    }
    this.buffer = merged.slice(start);
    if (this.buffer.length > LAN_FRAME_MAX_BYTES) {
      this.buffer = new Uint8Array(0);
      this.overflowed = true;
    }
    return out;
  }
}

function parseLine(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return undefined;
  }
}

export function encodeFrame(payload: unknown): Uint8Array | null {
  let text: string;
  try {
    text = JSON.stringify(payload);
  } catch {
    return null;
  }
  if (typeof text !== 'string') return null;
  const bytes = encodeUtf8(`${text}\n`);
  return bytes.length > LAN_FRAME_MAX_BYTES ? null : bytes;
}

/** Fixed port the TV tries first, so a phone can find it again after the TV restarts. */
export const REMOTE_LAN_PORT = 47820;

/** `ip:port`, or null when either half is unusable. */
export function lanEndpoint(ip: string | null, port: number | null): string | null {
  if (!ip || !port || !Number.isInteger(port) || port < 1 || port > 65535) return null;
  if (!/^\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(ip)) return null;
  return `${ip}:${port}`;
}

export function parseLanEndpoint(value: unknown): { host: string; port: number } | null {
  if (typeof value !== 'string') return null;
  const match = /^(\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}):(\d{1,5})$/.exec(value.trim());
  if (!match) return null;
  const port = Number(match[2]);
  const host = match[1] ?? '';
  if (!Number.isInteger(port) || port < 1 || port > 65535) return null;
  if (host.split('.').some((part) => Number(part) > 255)) return null;
  return { host, port };
}
