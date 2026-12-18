/**
 * Typed-code pairing key exchange.
 *
 * SPAKE2 and CPace need arbitrary point addition. CryptoKit on the watch only
 * exposes X25519 and P-256 as Diffie-Hellman (a fixed base point), so those
 * PAKEs cannot be built from the primitives both sides actually have without
 * hand-rolling a curve. This exchange is X25519 (RFC 7748) plus HKDF-SHA256
 * (RFC 5869) plus HMAC-SHA256.
 *
 * JS uses @noble/curves for X25519 and the HMAC already in crypto.ts for HKDF.
 * Swift uses CryptoKit Curve25519.KeyAgreement, HKDF, and HMAC. The transcript
 * below is the byte contract both sides must build.
 *
 * The 6-digit code is the HKDF salt and a line of the transcript. The session
 * secret is the second half of the HKDF output and is never sent. A passive
 * listener who does not hold a private key cannot test other codes against
 * the confirmation tag, because that tag is keyed by a digest of the
 * Diffie-Hellman secret.
 *
 * An active attacker who replaces both public keys learns each side's
 * Diffie-Hellman secret and can try the 6-digit code offline against a tag.
 * That attacker cannot make both screens show the same comparison code: each
 * side derives four digits from its own shared secret and the public keys it
 * actually saw. The TV's Allow button tells the person to check that the
 * phone or watch shows the same digits. A hello is limited per code, and an
 * unaccepted claim drops after 15 seconds. The role is a transcript field, so
 * it cannot be flipped after the tag is checked.
 *
 * Transcript, UTF-8, lines joined by `\n`:
 *   anthem-pair-v2
 *   <6-digit code>
 *   <phone|watch>
 *   <nonce hex>
 *   <controller X25519 public key, 64 lowercase hex>
 *   <TV X25519 public key, 64 lowercase hex>
 *   <pairing id, 32 lowercase hex>
 *   <QR token hex, or an empty line>
 *
 * HKDF-SHA256(ikm = X25519 shared secret, salt = UTF-8 code,
 * info = UTF-8 "AnthemGymTimer-pair-v2\n" + transcript, L = 64).
 * mac key = bytes 0..32, session secret = bytes 32..64.
 * offer tag = HMAC-SHA256(mac key, UTF-8 "offer\n" + transcript).
 * accept tag = HMAC-SHA256(mac key, UTF-8 "accept\n" + transcript).
 *
 * Comparison code, four digits. HKDF-SHA256(ikm = X25519 shared secret,
 * salt = 32 zero bytes, info = the comparison transcript, L = 4).
 * The integer is the first four bytes, big-endian, modulo 10000, zero-padded.
 * Comparison transcript, UTF-8, lines joined by `\n` (the 6-digit code is not
 * an input; it stays in the confirmation tag):
 *   anthem-pair-sas-v2
 *   <phone|watch>
 *   <nonce hex>
 *   <controller public key hex>
 *   <TV public key hex>
 *   <pairing id>
 */

import { x25519 } from '@noble/curves/ed25519';

import { hexDecode, hexEncode, hmacSha256, macEqual, utf8Bytes } from './crypto';

export const PAIR_TRANSCRIPT_LABEL = 'anthem-pair-v2';
export const PAIR_HKDF_LABEL = 'AnthemGymTimer-pair-v2';
export const PAIR_SAS_LABEL = 'anthem-pair-sas-v2';

export type PairRole = 'phone' | 'watch';

export interface ExchangeKeyPair {
  privateKey: Uint8Array;
  publicKey: Uint8Array;
}

export interface PairTranscriptFields {
  code: string;
  role: PairRole;
  nonce: string;
  controllerPublic: Uint8Array;
  tvPublic: Uint8Array;
  pairingId: string;
  /** QR token. Empty when this is a typed code. */
  token: string | null;
}

export interface DerivedPairKeys {
  macKey: Uint8Array;
  sessionSecret: Uint8Array;
}

export function exchangeKeyPair(randomBytes: (count: number) => Uint8Array): ExchangeKeyPair | null {
  const seed = randomBytes(32);
  if (seed.length !== 32) return null;
  try {
    const publicKey = x25519.getPublicKey(seed);
    if (publicKey.length !== 32) return null;
    return { privateKey: seed, publicKey };
  } catch {
    return null;
  }
}

export function publicKeyFromHex(hex: string): Uint8Array | null {
  const bytes = hexDecode(hex);
  if (!bytes || bytes.length !== 32) return null;
  return bytes;
}

/** UTF-8 transcript. Public keys are lowercase hex. */
export function pairTranscript(fields: PairTranscriptFields): string {
  return [
    PAIR_TRANSCRIPT_LABEL,
    fields.code,
    fields.role,
    fields.nonce,
    hexEncode(fields.controllerPublic),
    hexEncode(fields.tvPublic),
    fields.pairingId,
    fields.token ?? '',
  ].join('\n');
}

function hkdfSha256(ikm: Uint8Array, salt: Uint8Array, info: Uint8Array, length: number): Uint8Array {
  const hashLen = 32;
  const realSalt = salt.length > 0 ? salt : new Uint8Array(hashLen);
  const prk = hmacSha256(realSalt, ikm);
  const blocks = Math.ceil(length / hashLen);
  const out = new Uint8Array(blocks * hashLen);
  let previous: Uint8Array<ArrayBufferLike> = new Uint8Array(0);
  let offset = 0;
  for (let counter = 1; counter <= blocks; counter += 1) {
    const input = new Uint8Array(previous.length + info.length + 1);
    input.set(previous, 0);
    input.set(info, previous.length);
    input[input.length - 1] = counter;
    previous = hmacSha256(prk, input);
    out.set(previous, offset);
    offset += previous.length;
  }
  return out.subarray(0, length) as Uint8Array;
}

function sharedSecret(privateKey: Uint8Array, peerPublic: Uint8Array): Uint8Array | null {
  try {
    const secret = x25519.getSharedSecret(privateKey, peerPublic);
    if (secret.length !== 32) return null;
    if (secret.every((byte) => byte === 0)) return null;
    return secret as Uint8Array;
  } catch {
    return null;
  }
}

/**
 * Both sides call this with their own private key and the peer's public key.
 * The transcript's public keys must already be in controller/TV order.
 */
export function derivePairKeys(
  privateKey: Uint8Array,
  peerPublic: Uint8Array,
  fields: PairTranscriptFields,
): DerivedPairKeys | null {
  if (privateKey.length !== 32 || peerPublic.length !== 32) return null;
  const secret = sharedSecret(privateKey, peerPublic);
  if (!secret) return null;
  const transcript = pairTranscript(fields);
  const okm = hkdfSha256(secret, utf8Bytes(fields.code), utf8Bytes(`${PAIR_HKDF_LABEL}\n${transcript}`), 64);
  return { macKey: okm.subarray(0, 32) as Uint8Array, sessionSecret: okm.subarray(32) as Uint8Array };
}

export function confirmTag(macKey: Uint8Array, label: 'offer' | 'accept', transcript: string): string {
  return hexEncode(hmacSha256(macKey, utf8Bytes(`${label}\n${transcript}`)));
}

export function confirmTagMatches(macKey: Uint8Array, label: 'offer' | 'accept', transcript: string, tag: string): boolean {
  return macEqual(confirmTag(macKey, label, transcript), tag);
}

export interface ComparisonFields {
  role: PairRole;
  nonce: string;
  controllerPublic: Uint8Array;
  tvPublic: Uint8Array;
  pairingId: string;
}

/** Public keys each side actually saw. A swapped key changes this string. */
export function comparisonTranscript(fields: ComparisonFields): string {
  return [
    PAIR_SAS_LABEL,
    fields.role,
    fields.nonce,
    hexEncode(fields.controllerPublic),
    hexEncode(fields.tvPublic),
    fields.pairingId,
  ].join('\n');
}

/**
 * Four digits both screens show after the offer tag checks out.
 * `peerPublic` is the other side's X25519 key as this side received it.
 */
export function comparisonCode(privateKey: Uint8Array, peerPublic: Uint8Array, fields: ComparisonFields): string | null {
  const secret = sharedSecret(privateKey, peerPublic);
  if (!secret) return null;
  const okm = hkdfSha256(secret, new Uint8Array(0), utf8Bytes(comparisonTranscript(fields)), 4);
  const n =
    (((okm[0] ?? 0) << 24) | ((okm[1] ?? 0) << 16) | ((okm[2] ?? 0) << 8) | (okm[3] ?? 0)) >>> 0;
  return String(n % 10000).padStart(4, '0');
}

/** Phone and watch, while they wait for Allow. Keep this string identical in WatchExchange.swift. */
export function confirmTvShows(sas: string): string {
  return `Confirm the TV shows ${sas}`;
}

/** Phone pairing screen while the TV is asking for Allow. The typed code field stays hidden. */
export function pressAllowOnTv(message: string | null): string {
  const digits = message?.match(/\d{4}/)?.[0];
  if (digits) return `Press Allow on the TV if it shows ${digits}`;
  return 'Press Allow on the TV. Do not type a code on this phone.';
}

/** The 6-digit field is for typing a code, not for the 4-digit Allow check. */
export function showsManualPairField(pairing: boolean): boolean {
  return !pairing;
}

/** TV Allow prompt. The person has to see the same digits on the controller. */
export function allowControlLabel(who: string, sas: string): string {
  return `Allow ${who} to control this TV? Check that it shows ${sas}.`;
}
