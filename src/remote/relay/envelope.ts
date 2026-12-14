/**
 * Signed wrapper around one remote-protocol JSON object (watch or phone).
 * `body` is that object without the trailing newline.
 */

import { hmacHex, macEqual } from './crypto';
import { protocolInRange, REMOTE_MAX_BYTES, REMOTE_PROTOCOL_MIN, REMOTE_PROTOCOL_VERSION } from '../protocol';

export const RELAY_SKEW_MS = 60_000;

export interface RelayEnvelope {
  v: 1 | 2;
  type: 'relay';
  seq: number;
  ts: number;
  body: string;
  mac: string;
}

/** Version 1 canonical form. sealRelay still writes it so an older peer's check passes. */
export function relayCanonical(seq: number, ts: number, body: string): string {
  return `1.${seq}.${ts}.${body}`;
}

function relayCanonicalFor(version: number, seq: number, ts: number, body: string): string {
  if (version === 1) return relayCanonical(seq, ts, body);
  return `${version}.${seq}.${ts}.${body}`;
}

export function sealRelay(secretHex: string, body: string, seq: number, ts: number): RelayEnvelope | null {
  if (!Number.isInteger(seq) || seq < 1 || !Number.isInteger(ts)) return null;
  if (body.length === 0 || utf8Size(body) > REMOTE_MAX_BYTES || body.includes('\n')) return null;
  const mac = hmacHex(secretHex, relayCanonical(seq, ts, body));
  if (!mac) return null;
  return { v: 1, type: 'relay', seq, ts, body, mac };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function utf8Size(text: string): number {
  let size = 0;
  for (const char of text) {
    const code = char.codePointAt(0) ?? 0;
    if (code <= 0x7f) size += 1;
    else if (code <= 0x7ff) size += 2;
    else if (code <= 0xffff) size += 3;
    else size += 4;
  }
  return size;
}

/**
 * Returns the remote-protocol body when the MAC, clock, and replay cache agree.
 * `seen` maps a MAC to the time it was accepted. Entries older than the skew window drop out.
 */
export function openRelay(
  secretHex: string,
  payload: unknown,
  now: number,
  seen: Map<string, number>,
): string | null {
  if (!isRecord(payload)) return null;
  if (typeof payload.v !== 'number' || !Number.isInteger(payload.v) || payload.type !== 'relay') return null;
  if (!protocolInRange(payload.v)) return null;
  if (typeof payload.seq !== 'number' || !Number.isInteger(payload.seq) || payload.seq < 1) return null;
  if (typeof payload.ts !== 'number' || !Number.isInteger(payload.ts)) return null;
  if (typeof payload.body !== 'string' || typeof payload.mac !== 'string') return null;
  if (Math.abs(now - payload.ts) > RELAY_SKEW_MS) return null;
  if (payload.body.length === 0 || utf8Size(payload.body) > REMOTE_MAX_BYTES) return null;
  const expected = hmacHex(secretHex, relayCanonicalFor(payload.v, payload.seq, payload.ts, payload.body));
  if (!expected || !macEqual(expected, payload.mac)) return null;
  pruneSeen(seen, now);
  if (seen.has(payload.mac)) return null;
  seen.set(payload.mac, now);
  return payload.body;
}

/**
 * A relay envelope whose protocol number this build will not run.
 * Null when the payload is not a well-formed envelope, including one we accept.
 * The session uses this to show the update line instead of dropping the frame.
 */
export function relayVersionFault(payload: unknown): number | null {
  if (!isRecord(payload) || payload.type !== 'relay') return null;
  if (typeof payload.v !== 'number' || !Number.isInteger(payload.v)) return null;
  if (payload.v >= REMOTE_PROTOCOL_MIN && payload.v <= REMOTE_PROTOCOL_VERSION) return null;
  if (typeof payload.body !== 'string' || typeof payload.mac !== 'string') return null;
  return payload.v;
}

function pruneSeen(seen: Map<string, number>, now: number): void {
  for (const [mac, ts] of seen) {
    if (now - ts > RELAY_SKEW_MS) seen.delete(mac);
  }
}
