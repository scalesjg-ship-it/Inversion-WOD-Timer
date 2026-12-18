import { x25519 } from '@noble/curves/ed25519';
import { describe, expect, it } from 'vitest';

import { hexDecode, hexEncode, hmacSha256, utf8Bytes } from './crypto';
import {
  comparisonCode,
  confirmTag,
  confirmTagMatches,
  confirmTvShows,
  pressAllowOnTv,
  showsManualPairField,
  derivePairKeys,
  exchangeKeyPair,
  pairTranscript,
  type PairTranscriptFields,
} from './exchange';

const ALICE_PRIVATE = '77076d0a7318a57d3c16c17251b26645df4c2f87ebc0992ab177fba51db92c2a';
const BOB_PRIVATE = '5dab087e624a8a4b79e17f8b83800ee66f3bb1292618b6fd1c2f8b27ff88e0eb';
const BOB_PUBLIC = 'de9edb7d7b7dc1b4d35b61c2ece435373f8343c85b78674dadfc7e146f882b4f';
const RFC_SHARED = '4a5d9d5ba4ce2de1728e3bf480350f25e07e21c947d19e3376f09b3c1e161742';

function bytes(hex: string): Uint8Array {
  const decoded = hexDecode(hex);
  if (!decoded) throw new Error('bad hex');
  return decoded;
}

function fields(code: string, token: string | null, controller: Uint8Array, tv: Uint8Array): PairTranscriptFields {
  return {
    code,
    role: 'phone',
    nonce: 'ab'.repeat(16),
    controllerPublic: controller,
    tvPublic: tv,
    pairingId: 'cd'.repeat(16),
    token,
  };
}

describe('pairing key exchange', () => {
  it('matches the RFC 7748 X25519 shared secret', () => {
    const shared = x25519.getSharedSecret(bytes(ALICE_PRIVATE), bytes(BOB_PUBLIC));
    expect(hexEncode(shared)).toBe(RFC_SHARED);
    expect(hexEncode(x25519.getSharedSecret(bytes(BOB_PRIVATE), x25519.getPublicKey(bytes(ALICE_PRIVATE))))).toBe(RFC_SHARED);
  });

  it('derives the same session secret from both sides when the code matches', () => {
    const controller = exchangeKeyPair((count) => new Uint8Array(count).fill(3));
    const tv = exchangeKeyPair((count) => new Uint8Array(count).fill(9));
    expect(controller).not.toBeNull();
    expect(tv).not.toBeNull();
    if (!controller || !tv) return;
    const transcriptFields = fields('814947', null, controller.publicKey, tv.publicKey);
    const fromPhone = derivePairKeys(controller.privateKey, tv.publicKey, transcriptFields);
    const fromTv = derivePairKeys(tv.privateKey, controller.publicKey, transcriptFields);
    expect(fromPhone).not.toBeNull();
    expect(hexEncode(fromPhone?.sessionSecret ?? new Uint8Array())).toBe(hexEncode(fromTv?.sessionSecret ?? new Uint8Array()));
    expect(hexEncode(fromPhone?.macKey ?? new Uint8Array())).toBe(hexEncode(fromTv?.macKey ?? new Uint8Array()));
    const transcript = pairTranscript(transcriptFields);
    const tag = confirmTag(fromPhone?.macKey ?? new Uint8Array(), 'offer', transcript);
    expect(confirmTagMatches(fromTv?.macKey ?? new Uint8Array(), 'offer', transcript, tag)).toBe(true);
    expect(fromPhone?.sessionSecret).toHaveLength(32);
  });

  it('binds the QR token into the transcript', () => {
    const controller = exchangeKeyPair((count) => new Uint8Array(count).fill(4));
    const tv = exchangeKeyPair((count) => new Uint8Array(count).fill(5));
    if (!controller || !tv) throw new Error('keys');
    const transcriptFields = fields('123456', 'aa'.repeat(16), controller.publicKey, tv.publicKey);
    const derived = derivePairKeys(controller.privateKey, tv.publicKey, transcriptFields);
    const typed = derivePairKeys(controller.privateKey, tv.publicKey, { ...transcriptFields, token: null });
    expect(hexEncode(typed?.sessionSecret ?? new Uint8Array())).not.toBe(hexEncode(derived?.sessionSecret ?? new Uint8Array()));
    expect(derived?.macKey).toHaveLength(32);
  });

  it('fails the confirmation when the code is wrong, the tag is tampered, or the accept is replayed', () => {
    const controller = exchangeKeyPair((count) => new Uint8Array(count).fill(7));
    const tv = exchangeKeyPair((count) => new Uint8Array(count).fill(8));
    const other = exchangeKeyPair((count) => new Uint8Array(count).fill(11));
    if (!controller || !tv || !other) throw new Error('keys');
    const right = fields('814947', null, controller.publicKey, tv.publicKey);
    const wrong = fields('000000', null, controller.publicKey, tv.publicKey);
    const phone = derivePairKeys(controller.privateKey, tv.publicKey, right);
    const tvRight = derivePairKeys(tv.privateKey, controller.publicKey, right);
    const tvWrong = derivePairKeys(tv.privateKey, controller.publicKey, wrong);
    expect(phone && tvRight && tvWrong).toBeTruthy();
    if (!phone || !tvRight || !tvWrong) return;
    expect(hexEncode(phone.sessionSecret)).not.toBe(hexEncode(tvWrong.sessionSecret));
    const transcript = pairTranscript(right);
    const offer = confirmTag(phone.macKey, 'offer', transcript);
    expect(confirmTagMatches(tvRight.macKey, 'offer', transcript, offer)).toBe(true);
    expect(confirmTagMatches(tvWrong.macKey, 'offer', pairTranscript(wrong), offer)).toBe(false);
    const flipped = `${offer.slice(0, -1)}${offer.endsWith('a') ? 'b' : 'a'}`;
    expect(confirmTagMatches(tvRight.macKey, 'offer', transcript, flipped)).toBe(false);
    const accept = confirmTag(phone.macKey, 'accept', transcript);
    const replayedAgainst = derivePairKeys(other.privateKey, controller.publicKey, {
      ...right,
      tvPublic: other.publicKey,
    });
    expect(confirmTagMatches(replayedAgainst?.macKey ?? new Uint8Array(), 'accept', pairTranscript({ ...right, tvPublic: other.publicKey }), accept)).toBe(false);
    // The tag covers the transcript, so a copied accept for a new nonce does not verify.
    const otherNonce = pairTranscript({ ...right, nonce: 'ff'.repeat(16) });
    expect(confirmTag(phone.macKey, 'accept', otherNonce)).not.toBe(accept);
    expect(hmacSha256(phone.macKey, utf8Bytes(`accept\n${transcript}`))).toHaveLength(32);
  });

  it('shows the same comparison code to both sides, and a swapped key does not', () => {
    const phone = exchangeKeyPair((count) => new Uint8Array(count).fill(7));
    const tv = exchangeKeyPair((count) => new Uint8Array(count).fill(8));
    const attacker = exchangeKeyPair((count) => new Uint8Array(count).fill(13));
    if (!phone || !tv || !attacker) throw new Error('keys');
    const honest = {
      role: 'phone' as const,
      nonce: 'ab'.repeat(16),
      controllerPublic: phone.publicKey,
      tvPublic: tv.publicKey,
      pairingId: 'cd'.repeat(16),
    };
    const onPhone = comparisonCode(phone.privateKey, tv.publicKey, honest);
    const onTv = comparisonCode(tv.privateKey, phone.publicKey, honest);
    expect(onPhone).toMatch(/^\d{4}$/);
    expect(onPhone).toBe(onTv);
    expect(confirmTvShows(onPhone ?? '')).toBe(`Confirm the TV shows ${onPhone}`);
    expect(pressAllowOnTv(confirmTvShows('6154'))).toBe('Press Allow on the TV if it shows 6154');
    expect(pressAllowOnTv(null)).toBe('Press Allow on the TV. Do not type a code on this phone.');
    expect(showsManualPairField(false)).toBe(true);
    expect(showsManualPairField(true)).toBe(false);
    // The attacker sits between them and substitutes a key on each side.
    const phoneSees = comparisonCode(phone.privateKey, attacker.publicKey, {
      ...honest,
      tvPublic: attacker.publicKey,
    });
    const tvSees = comparisonCode(tv.privateKey, attacker.publicKey, {
      ...honest,
      controllerPublic: attacker.publicKey,
    });
    expect(phoneSees).toMatch(/^\d{4}$/);
    expect(tvSees).toMatch(/^\d{4}$/);
    expect(phoneSees).not.toBe(tvSees);
    expect(phoneSees).not.toBe(onPhone);
  });
});
