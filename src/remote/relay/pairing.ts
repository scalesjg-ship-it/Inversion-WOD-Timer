/**
 * Pairing for the remote-control relay. An Apple Watch and a phone use the same handshake.
 * The 6-digit code only names the first channel. After the controller accepts,
 * both sides move to a long random channel and keep one shared secret.
 *
 * A phone that scanned the TV's QR code also knows a one-time 128-bit token.
 * It proves that in its hello, and the TV then sends the secret wrapped with a
 * key derived from the token instead of in the clear. A typed code (and every
 * Apple Watch that still speaks version 1) gets the plain offer the watch has
 * always understood.
 *
 * Hello and offer carry the protocol number and a capabilities list. Version 1
 * is still accepted. A version outside 1...2 is a mismatch, not a silent drop:
 * the TV answers with `reject` and the controller shows the update line.
 */

import {
  ourCapabilities,
  protocolInRange,
  REMOTE_PROTOCOL_VERSION,
  type RemotePeer,
} from '../protocol';

import { hexDecode, hexEncode, hmacHex, macEqual } from './crypto';

export const PAIRING_CODE_LENGTH = 6;
export const PAIRING_TTL_MS = 10 * 60 * 1000;
export const HANDSHAKE_PREFIX = 'americana-pair-';
export const SESSION_PREFIX = 'americana-session-';

/** Shown when the watch socket fails. The digits were not checked. */
export const PAIRING_NETWORK_MESSAGE = "Can't reach the pairing server. Check the internet.";
/** Shown when Realtime rejects the join. A wrong code does not do this. */
export const PAIRING_SERVER_MESSAGE = 'The pairing server refused the connection.';
/** Shown after a successful join when the TV never offers a secret. */
export const PAIRING_CODE_MESSAGE = 'That code was not accepted. It may be wrong or expired.';
export const PAIRING_STORAGE_KEY = 'americana.watch.relay.v1';
/** Every paired controller on a TV. Replaces PAIRING_STORAGE_KEY, which held one watch. */
export const PAIRINGS_STORAGE_KEY = 'americana.remote.pairings.v1';
/** A TV keeps at most this many controllers. Pairing one more drops the oldest phone. */
export const MAX_PAIRINGS = 8;
export const PAIRING_TOKEN_HEX = 32;
export const DEVICE_NAME_MAX = 32;
export const PAIRING_ID_HEX = 32;
export const PAIRING_SECRET_HEX = 64;
export const PAIRING_NONCE_HEX = 32;

const CODE_PATTERN = /^\d{6}$/;
const ID_PATTERN = /^[0-9a-f]{32}$/;
const SECRET_PATTERN = /^[0-9a-f]{64}$/;

export type RemoteDevice = 'watch' | 'phone';

/**
 * One paired controller. A record without `device` is an Apple Watch: that is
 * what the watch-only build saved, and what a watch hello still produces.
 */
export interface RemotePairing {
  pairingId: string;
  secret: string;
  pairedAt: number;
  device?: 'phone';
  name?: string;
  /** Protocol number announced at pairing. Absent means version 1. */
  proto?: number;
}

/** The Apple Watch name for a pairing record. Same shape. */
export type WatchPairing = RemotePairing;

export interface HandshakeSession {
  code: string;
  pairingId: string;
  secret: string;
  expiresAt: number;
  watchNonce: string | null;
  /** One-time QR token. A phone that proves it gets a wrapped secret. */
  token?: string;
  /** Set from the hello that claimed this handshake. */
  device?: 'phone';
  name?: string;
  /** The hello proved the QR token, so the offer was wrapped. */
  proven?: boolean;
  /** Protocol number from the hello that claimed this handshake. Absent means 1. */
  peerVersion?: number;
}

export interface HelloMessage {
  v: 1 | 2;
  kind: 'hello';
  nonce: string;
  /** Capabilities this controller implements. Version 2 sends the full list. */
  cap?: string[];
  /** Phone only. A watch hello has none of these. */
  device?: 'phone';
  name?: string;
  /** HMAC-SHA256(token, "hello." + nonce), hex. Present when the phone scanned the QR code. */
  proof?: string;
}

export interface OfferMessage {
  v: 1 | 2;
  kind: 'offer';
  pairingId: string;
  /** Capabilities this TV implements. Present on a version-2 offer. */
  cap?: string[];
  /** Plain secret. What a version-1 watch reads. */
  secret?: string;
  /** Secret XOR HMAC-SHA256(token, "wrap." + pairingId + "." + nonce), hex. */
  sealed?: string;
}

export interface AcceptMessage {
  v: 1 | 2;
  kind: 'accept';
  pairingId: string;
  nonce: string;
}

/** The peer's protocol number is outside the range this build runs. */
export interface RejectMessage {
  v: 1 | 2;
  kind: 'reject';
  reason: 'version';
  proto: number;
  /** The device the person should update. */
  device: RemotePeer;
}

export type HandshakeMessage = HelloMessage | OfferMessage | AcceptMessage | RejectMessage;

export type HandshakeRead =
  | { ok: true; message: HandshakeMessage }
  | { ok: false; reason: 'version'; version: number }
  | { ok: false; reason: 'malformed' };

/**
 * The channel name is the six digits only. A space in "814 947" is display
 * formatting and must not change the channel.
 */
export function normalizePairingCode(value: string): string | null {
  const digits = value.replace(/\D/g, '');
  return isPairingCode(digits) ? digits : null;
}

export function formatPairingCode(code: string): string {
  const digits = normalizePairingCode(code);
  if (!digits) return code;
  return `${digits.slice(0, 3)} ${digits.slice(3)}`;
}

export function handshakeChannel(code: string): string {
  const digits = normalizePairingCode(code);
  return `${HANDSHAKE_PREFIX}${digits ?? code}`;
}

export type PairingFault =
  | { type: 'send-before-open' }
  | { type: 'transport' }
  | { type: 'join-rejected'; reason: string }
  | { type: 'no-offer' };

export type PairingFaultClass = {
  blame: 'none' | 'network' | 'server' | 'code';
  message: string | null;
};

/**
 * The 6-digit code is the Realtime channel name. The server does not accept
 * or reject those digits. A join failure is a network or server problem.
 * A wrong or expired code joins an empty channel and never receives an offer.
 * Sending before the watch socket opens is a watchOS race, not a bad code.
 */
export function classifyPairingFault(fault: PairingFault): PairingFaultClass {
  switch (fault.type) {
    case 'send-before-open':
      return { blame: 'none', message: null };
    case 'transport':
      return { blame: 'network', message: PAIRING_NETWORK_MESSAGE };
    case 'join-rejected':
      return { blame: 'server', message: PAIRING_SERVER_MESSAGE };
    case 'no-offer':
      return { blame: 'code', message: PAIRING_CODE_MESSAGE };
    default: {
      const unexpected: never = fault;
      return unexpected;
    }
  }
}

export function sessionChannel(pairingId: string): string {
  return `${SESSION_PREFIX}${pairingId}`;
}

/** Decimal digits from unbiased bytes. 250 and above are skipped so modulo 10 is flat. */
export function digitsFromBytes(bytes: Uint8Array, length: number): string | null {
  let out = '';
  for (const byte of bytes) {
    if (byte >= 250) continue;
    out += String(byte % 10);
    if (out.length === length) return out;
  }
  return null;
}

export function isPairingCode(value: string): boolean {
  return CODE_PATTERN.test(value);
}

export function isPairingCodeCurrent(expiresAt: number, now: number): boolean {
  return Number.isFinite(expiresAt) && Number.isFinite(now) && now < expiresAt;
}

export function createHandshake(now: number, randomBytes: (count: number) => Uint8Array): HandshakeSession | null {
  const code = digitsFromBytes(randomBytes(32), PAIRING_CODE_LENGTH);
  const pairingId = hexEncode(randomBytes(16));
  const secret = hexEncode(randomBytes(32));
  if (!code || !ID_PATTERN.test(pairingId) || !SECRET_PATTERN.test(secret)) return null;
  return {
    code,
    pairingId,
    secret,
    expiresAt: now + PAIRING_TTL_MS,
    watchNonce: null,
  };
}

/** Adds the one-time QR token. Kept apart so the watch handshake draws the same random bytes as before. */
export function withPairingToken(session: HandshakeSession, randomBytes: (count: number) => Uint8Array): HandshakeSession {
  const token = hexEncode(randomBytes(16));
  return TOKEN_PATTERN.test(token) ? { ...session, token } : session;
}

const TOKEN_PATTERN = /^[0-9a-f]{32}$/;

export function isPairingToken(value: unknown): value is string {
  return typeof value === 'string' && TOKEN_PATTERN.test(value);
}

/** Printable device label, at most DEVICE_NAME_MAX characters. */
export function cleanDeviceName(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const text = value.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, DEVICE_NAME_MAX);
  return text.length > 0 ? text : undefined;
}

export function parsePairingRecord(value: unknown): RemotePairing | null {
  if (!value || typeof value !== 'object') return null;
  const record = value as Record<string, unknown>;
  if (typeof record.pairingId !== 'string' || !ID_PATTERN.test(record.pairingId)) return null;
  if (typeof record.secret !== 'string' || !SECRET_PATTERN.test(record.secret)) return null;
  if (typeof record.pairedAt !== 'number' || !Number.isFinite(record.pairedAt)) return null;
  const parsed: RemotePairing = { pairingId: record.pairingId, secret: record.secret, pairedAt: record.pairedAt };
  if (record.device === 'phone') parsed.device = 'phone';
  const name = cleanDeviceName(record.name);
  if (name) parsed.name = name;
  if (record.proto === 2) parsed.proto = 2;
  return parsed;
}

/** Saved list of controllers. Bad entries and repeats are dropped. */
export function parsePairingList(value: unknown): RemotePairing[] {
  if (!Array.isArray(value)) return [];
  const out: RemotePairing[] = [];
  for (const item of value) {
    const record = parsePairingRecord(item);
    if (!record || out.some((existing) => existing.pairingId === record.pairingId)) continue;
    out.push(record);
  }
  return out.slice(-MAX_PAIRINGS);
}

export function deviceOf(pairing: Pick<RemotePairing, 'device'>): RemoteDevice {
  return pairing.device === 'phone' ? 'phone' : 'watch';
}

/**
 * Add or replace one controller. When the list is full, the oldest phone goes
 * first; a watch is dropped only when every slot is a watch.
 */
export function upsertPairing(list: readonly RemotePairing[], next: RemotePairing): RemotePairing[] {
  const rest = list.filter((item) => item.pairingId !== next.pairingId);
  while (rest.length >= MAX_PAIRINGS) {
    const phones = rest.filter((item) => item.device === 'phone').sort((a, b) => a.pairedAt - b.pairedAt);
    const victim = phones[0] ?? [...rest].sort((a, b) => a.pairedAt - b.pairedAt)[0];
    if (!victim) break;
    rest.splice(rest.indexOf(victim), 1);
  }
  return [...rest, next];
}

/** Proof that a hello came from a phone that read the QR token. */
export function helloProof(token: string, nonce: string): string | null {
  return hmacHex(token, `hello.${nonce}`);
}

export function verifyHelloProof(token: string, nonce: string, proof: string): boolean {
  const expected = helloProof(token, nonce);
  return expected !== null && macEqual(expected, proof);
}

/**
 * XOR the 32-byte secret with HMAC-SHA256(token, "wrap.<pairingId>.<nonce>").
 * The same call unwraps. Returns null on malformed input.
 */
export function wrapSecret(token: string, pairingId: string, nonce: string, secretHex: string): string | null {
  const pad = hmacHex(token, `wrap.${pairingId}.${nonce}`);
  const padBytes = pad ? hexDecode(pad) : null;
  const secretBytes = hexDecode(secretHex);
  if (!padBytes || !secretBytes || padBytes.length !== 32 || secretBytes.length !== 32) return null;
  const out = new Uint8Array(32);
  for (let i = 0; i < 32; i += 1) out[i] = (secretBytes[i] ?? 0) ^ (padBytes[i] ?? 0);
  return hexEncode(out);
}

function isHex(value: unknown, length: number): value is string {
  return typeof value === 'string' && value.length === length && /^[0-9a-f]+$/.test(value);
}

function handshakeVersion(value: unknown): 1 | 2 | null {
  if (value !== 1 && value !== 2) return null;
  return value;
}

function readCap(value: unknown): string[] | undefined {
  if (!Array.isArray(value) || value.length === 0 || value.length > 16) return undefined;
  const out: string[] = [];
  for (const item of value) {
    if (typeof item !== 'string' || !/^[a-z][a-z0-9-]{0,31}$/.test(item) || out.includes(item)) return undefined;
    out.push(item);
  }
  return out;
}

export function readHandshake(value: unknown): HandshakeRead {
  if (!value || typeof value !== 'object') return { ok: false, reason: 'malformed' };
  const record = value as Record<string, unknown>;
  if (typeof record.v !== 'number' || !Number.isInteger(record.v)) return { ok: false, reason: 'malformed' };
  if (!protocolInRange(record.v)) return { ok: false, reason: 'version', version: record.v };
  const version = handshakeVersion(record.v);
  if (!version) return { ok: false, reason: 'malformed' };
  switch (record.kind) {
    case 'hello': {
      if (!isHex(record.nonce, PAIRING_NONCE_HEX)) return { ok: false, reason: 'malformed' };
      const hello: HelloMessage = { v: version, kind: 'hello', nonce: record.nonce };
      const cap = readCap(record.cap);
      if (cap) hello.cap = cap;
      if (record.device === 'phone') hello.device = 'phone';
      const name = cleanDeviceName(record.name);
      if (name) hello.name = name;
      if (isHex(record.proof, 64)) hello.proof = record.proof;
      return { ok: true, message: hello };
    }
    case 'offer': {
      if (!isHex(record.pairingId, PAIRING_ID_HEX)) return { ok: false, reason: 'malformed' };
      const cap = readCap(record.cap);
      if (isHex(record.secret, PAIRING_SECRET_HEX)) {
        return { ok: true, message: { v: version, kind: 'offer', pairingId: record.pairingId, secret: record.secret, ...(cap ? { cap } : {}) } };
      }
      if (isHex(record.sealed, PAIRING_SECRET_HEX)) {
        return { ok: true, message: { v: version, kind: 'offer', pairingId: record.pairingId, sealed: record.sealed, ...(cap ? { cap } : {}) } };
      }
      return { ok: false, reason: 'malformed' };
    }
    case 'accept':
      if (!isHex(record.pairingId, PAIRING_ID_HEX) || !isHex(record.nonce, PAIRING_NONCE_HEX)) {
        return { ok: false, reason: 'malformed' };
      }
      return { ok: true, message: { v: version, kind: 'accept', pairingId: record.pairingId, nonce: record.nonce } };
    case 'reject': {
      if (record.reason !== 'version') return { ok: false, reason: 'malformed' };
      if (record.device !== 'tv' && record.device !== 'phone' && record.device !== 'watch') {
        return { ok: false, reason: 'malformed' };
      }
      const proto = typeof record.proto === 'number' && Number.isInteger(record.proto) ? record.proto : 0;
      return { ok: true, message: { v: version, kind: 'reject', reason: 'version', proto, device: record.device } };
    }
    default:
      return { ok: false, reason: 'malformed' };
  }
}

export function parseHandshake(value: unknown): HandshakeMessage | null {
  const read = readHandshake(value);
  return read.ok ? read.message : null;
}

export function rejectMessage(device: RemotePeer, peerVersion: number): RejectMessage {
  return { v: 1, kind: 'reject', reason: 'version', proto: peerVersion, device };
}

/**
 * The watch reads `secret`. A phone that proved the QR token gets `sealed`,
 * so a listener on the 6-digit channel or the gym Wi-Fi does not see the key.
 */
export function offerMessage(session: HandshakeSession): OfferMessage {
  const version: 1 | 2 = session.peerVersion != null && session.peerVersion >= 2 ? 2 : 1;
  const cap = version >= 2 ? ourCapabilities() : undefined;
  if (session.proven && session.token && session.watchNonce) {
    const sealed = wrapSecret(session.token, session.pairingId, session.watchNonce, session.secret);
    if (sealed) return { v: version, kind: 'offer', pairingId: session.pairingId, sealed, ...(cap ? { cap } : {}) };
  }
  return { v: version, kind: 'offer', pairingId: session.pairingId, secret: session.secret, ...(cap ? { cap } : {}) };
}

export function helloMessage(nonce: string, phone?: { name?: string; token?: string }): HelloMessage {
  const hello: HelloMessage = { v: REMOTE_PROTOCOL_VERSION, kind: 'hello', nonce, cap: ourCapabilities() };
  if (!phone) return hello;
  hello.device = 'phone';
  const name = cleanDeviceName(phone.name);
  if (name) hello.name = name;
  if (phone.token) {
    const proof = helloProof(phone.token, nonce);
    if (proof) hello.proof = proof;
  }
  return hello;
}

/** Phone side: read the secret out of an offer, unwrapping it when it is sealed. */
export function secretFromOffer(offer: OfferMessage, nonce: string, token: string | null): string | null {
  if (offer.secret) return offer.secret;
  if (!offer.sealed || !token) return null;
  return wrapSecret(token, offer.pairingId, nonce, offer.sealed);
}

export function acceptMessage(pairingId: string, nonce: string): AcceptMessage {
  return { v: REMOTE_PROTOCOL_VERSION, kind: 'accept', pairingId, nonce };
}

/** First retry waits 500ms, then doubles, and stays at 15s. */
export function relayBackoffMs(attempt: number): number {
  const exp = Math.min(Math.max(attempt, 1) - 1, 5);
  return Math.min(15_000, 500 * 2 ** exp);
}
