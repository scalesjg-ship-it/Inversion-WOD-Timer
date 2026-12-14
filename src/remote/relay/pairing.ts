/**
 * Pairing for the remote-control relay. An Apple Watch and a phone use the same handshake.
 * The 6-digit code only names the first channel. After the controller accepts,
 * both sides move to a long random channel and keep one shared secret.
 *
 * The session secret is derived by both sides and is never put on the wire.
 * See src/remote/relay/exchange.ts. A version-1 hello is too old to finish
 * this exchange: the TV answers with `reject` and shows the update line.
 * An older controller ignores `reject` and then shows "That code was not
 * accepted" after its offer wait. A phone that already holds a QR token
 * refuses an offer that still carries a raw secret.
 */

import { ourCapabilities, REMOTE_PROTOCOL_VERSION, type RemotePeer } from '../protocol';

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
/** Typed-code and QR pairing speak protocol 2. Version 1 hellos get the update line. */
export const PAIRING_PROTOCOL_MIN = 2;
/** New hellos after this many claims retire the code. */
export const PAIRING_ATTEMPT_LIMIT = 5;
/** A hello that never accepts stops blocking the code after this long. */
export const PAIRING_CLAIM_MS = 15_000;
export const PAIRING_ATTEMPT_MESSAGE = 'Too many tries. Here is a new code.';
export const PAIRING_DENIED_MESSAGE = 'The TV did not allow this pairing.';
/** How long the controller waits for the person at the TV to tap Allow. */
export const PAIRING_CONFIRM_MS = 60_000;

/** What a controller does with an offer. A raw secret is refused, including when a QR token is held. */
export function controllerOfferDecision(offer: OfferMessage): 'reject-unsealed' | 'reject-old' | 'exchange' {
  if (offer.secret) return 'reject-unsealed';
  if (!offer.eph || !offer.conf) return 'reject-old';
  return 'exchange';
}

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
  /** Hellos that have claimed this code. A repeat of the same nonce does not count. */
  attempts: number;
  /** Role taken from the authenticated hello, never from a separate device field. */
  role?: 'phone' | 'watch';
  controllerPublic?: string;
  tvPublic?: string;
  tvPrivate?: string;
  /** QR token that was proved, bound into the key exchange. Null for a typed code. */
  claimToken?: string | null;
  cachedOffer?: OfferMessage;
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
  /** HMAC-SHA256(token, "hello." + nonce + "." + eph). Present when the phone scanned the QR code. */
  proof?: string;
  /** Authenticated role. The TV admits this, not `device`. */
  role?: 'phone' | 'watch';
  /** Controller X25519 public key, 64 lowercase hex. */
  eph?: string;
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
  /** TV X25519 public key, 64 lowercase hex. */
  eph?: string;
  /** HMAC of the offer transcript under the derived mac key. */
  conf?: string;
}

export interface AcceptMessage {
  v: 1 | 2;
  kind: 'accept';
  pairingId: string;
  nonce: string;
  /** HMAC of the accept transcript. Required before the TV asks to admit. */
  conf?: string;
}

/** Sent after the person at the TV taps Allow. The controller saves the derived secret only then. */
export interface ReadyMessage {
  v: 2;
  kind: 'ready';
  pairingId: string;
}

/** The peer's protocol number is outside the range this build runs, or the TV refused. */
export interface RejectMessage {
  v: 1 | 2;
  kind: 'reject';
  reason: 'version' | 'denied';
  proto: number;
  /** The device the person should update. `tv` when the TV refused. */
  device: RemotePeer;
}

export type HandshakeMessage = HelloMessage | OfferMessage | AcceptMessage | ReadyMessage | RejectMessage;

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
    attempts: 0,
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

/** Proof that a hello came from a phone that read the QR token. The ephemeral key is bound in. */
export function helloProof(token: string, nonce: string, eph: string): string | null {
  return hmacHex(token, `hello.${nonce}.${eph}`);
}

export function verifyHelloProof(token: string, nonce: string, proof: string, eph: string): boolean {
  const expected = helloProof(token, nonce, eph);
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
  if (record.v < 1 || record.v > REMOTE_PROTOCOL_VERSION) {
    return { ok: false, reason: 'version', version: record.v };
  }
  if (record.kind === 'hello' && record.v < PAIRING_PROTOCOL_MIN) {
    return { ok: false, reason: 'version', version: record.v };
  }
  const version = handshakeVersion(record.v);
  if (!version) return { ok: false, reason: 'malformed' };
  switch (record.kind) {
    case 'hello': {
      if (!isHex(record.nonce, PAIRING_NONCE_HEX)) return { ok: false, reason: 'malformed' };
      // A hello with no ephemeral key or role cannot finish the exchange. Treat it as too old.
      if (record.role !== 'phone' && record.role !== 'watch') return { ok: false, reason: 'version', version: record.v };
      if (!isHex(record.eph, 64)) return { ok: false, reason: 'version', version: record.v };
      const hello: HelloMessage = { v: version, kind: 'hello', nonce: record.nonce, role: record.role, eph: record.eph };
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
      const offer: OfferMessage = { v: version, kind: 'offer', pairingId: record.pairingId, ...(cap ? { cap } : {}) };
      if (isHex(record.secret, PAIRING_SECRET_HEX)) offer.secret = record.secret;
      if (isHex(record.sealed, PAIRING_SECRET_HEX)) offer.sealed = record.sealed;
      if (isHex(record.eph, 64)) offer.eph = record.eph;
      if (isHex(record.conf, 64)) offer.conf = record.conf;
      if (!offer.secret && !offer.sealed && !(offer.eph && offer.conf)) return { ok: false, reason: 'malformed' };
      return { ok: true, message: offer };
    }
    case 'accept': {
      if (!isHex(record.pairingId, PAIRING_ID_HEX) || !isHex(record.nonce, PAIRING_NONCE_HEX)) {
        return { ok: false, reason: 'malformed' };
      }
      const accept: AcceptMessage = { v: version, kind: 'accept', pairingId: record.pairingId, nonce: record.nonce };
      if (isHex(record.conf, 64)) accept.conf = record.conf;
      return { ok: true, message: accept };
    }
    case 'ready':
      if (!isHex(record.pairingId, PAIRING_ID_HEX)) return { ok: false, reason: 'malformed' };
      return { ok: true, message: { v: 2, kind: 'ready', pairingId: record.pairingId } };
    case 'reject': {
      if (record.reason !== 'version' && record.reason !== 'denied') return { ok: false, reason: 'malformed' };
      if (record.device !== 'tv' && record.device !== 'phone' && record.device !== 'watch') {
        return { ok: false, reason: 'malformed' };
      }
      const proto = typeof record.proto === 'number' && Number.isInteger(record.proto) ? record.proto : 0;
      return { ok: true, message: { v: version, kind: 'reject', reason: record.reason, proto, device: record.device } };
    }
    default:
      return { ok: false, reason: 'malformed' };
  }
}

export function parseHandshake(value: unknown): HandshakeMessage | null {
  const read = readHandshake(value);
  return read.ok ? read.message : null;
}

export function rejectMessage(device: RemotePeer, peerVersion: number, reason: 'version' | 'denied' = 'version'): RejectMessage {
  return { v: 1, kind: 'reject', reason, proto: peerVersion, device };
}

export function readyMessage(pairingId: string): ReadyMessage {
  return { v: 2, kind: 'ready', pairingId };
}

/** The offer carries public keys and a confirmation tag. The session secret is not in it. */
export function secureOffer(pairingId: string, tvPublicHex: string, conf: string): OfferMessage {
  return { v: 2, kind: 'offer', pairingId, cap: ourCapabilities(), eph: tvPublicHex, conf };
}

export function helloMessage(
  nonce: string,
  peer: { role: 'phone' | 'watch'; eph: string; name?: string; token?: string },
): HelloMessage {
  const hello: HelloMessage = {
    v: REMOTE_PROTOCOL_VERSION,
    kind: 'hello',
    nonce,
    cap: ourCapabilities(),
    role: peer.role,
    eph: peer.eph,
  };
  if (peer.role === 'phone') hello.device = 'phone';
  const name = cleanDeviceName(peer.name);
  if (name) hello.name = name;
  if (peer.token) {
    const proof = helloProof(peer.token, nonce, peer.eph);
    if (proof) hello.proof = proof;
  }
  return hello;
}

/**
 * A plain `secret` is never accepted. A phone that scanned the QR code must
 * ignore that downgrade. The sealed XOR form is also not the session key
 * anymore; callers that still pass it get null when a token is held and the
 * offer has a raw secret.
 */
export function secretFromOffer(offer: OfferMessage, nonce: string, token: string | null): string | null {
  // A raw secret is a downgrade. A phone holding a QR token must refuse it.
  if (offer.secret) return null;
  if (!offer.sealed || !token) return null;
  return wrapSecret(token, offer.pairingId, nonce, offer.sealed);
}

export function acceptMessage(pairingId: string, nonce: string, conf: string): AcceptMessage {
  return { v: REMOTE_PROTOCOL_VERSION, kind: 'accept', pairingId, nonce, conf };
}

/** First retry waits 500ms, then doubles, and stays at 15s. */
export function relayBackoffMs(attempt: number): number {
  const exp = Math.min(Math.max(attempt, 1) - 1, 5);
  return Math.min(15_000, 500 * 2 ** exp);
}
