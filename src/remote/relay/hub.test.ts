import { describe, expect, it } from 'vitest';

import { encodeMessage, updateAppMessage } from '../protocol';
import { Bus, Clock, counterBytes, Queue } from '../testing/rig';

import { hexEncode } from './crypto';
import { sealRelay } from './envelope';
import { confirmTag, confirmTagMatches, derivePairKeys, exchangeKeyPair, pairTranscript, publicKeyFromHex } from './exchange';
import {
  MAX_PAIRINGS,
  PAIRING_ATTEMPT_LIMIT,
  PAIRING_ATTEMPT_MESSAGE,
  PAIRING_CLAIM_MS,
  cleanDeviceName,
  controllerOfferDecision,
  helloMessage,
  handshakeChannel,
  parseHandshake,
  readHandshake,
  parsePairingList,
  parsePairingRecord,
  secretFromOffer,
  upsertPairing,
  verifyHelloProof,
  wrapSecret,
  type RemotePairing,
} from './pairing';
import { TvRelay, type LanPeer, type RemoteDeviceStatus, type RemoteSource } from './session';

const CONFIG = { url: 'https://example.supabase.co', anonKey: 'anon-key-value-1234567890' };
const TOKEN = '0f'.repeat(16);
const NONCE = 'ab'.repeat(16);
const PHONE_KEYS = exchangeKeyPair(() => new Uint8Array(32).fill(2));
const EPH = PHONE_KEYS ? hexEncode(PHONE_KEYS.publicKey) : '';

function pairing(index: number, device?: 'phone'): RemotePairing {
  const hex = index.toString(16).padStart(2, '0');
  return { pairingId: hex.repeat(16), secret: hex.repeat(32), pairedAt: 1000 + index, ...(device ? { device } : {}) };
}

describe('pairing records and proofs', () => {
  it('reads a watch-era record and a phone record', () => {
    expect(parsePairingRecord({ pairingId: 'aa'.repeat(16), secret: 'bb'.repeat(32), pairedAt: 5 })).toEqual({
      pairingId: 'aa'.repeat(16),
      secret: 'bb'.repeat(32),
      pairedAt: 5,
    });
    expect(
      parsePairingRecord({ pairingId: 'aa'.repeat(16), secret: 'bb'.repeat(32), pairedAt: 5, device: 'phone', name: ' iPhone\n ' }),
    ).toMatchObject({ device: 'phone', name: 'iPhone' });
    expect(parsePairingList([pairing(1), pairing(1), { junk: true }, pairing(2, 'phone')])).toHaveLength(2);
    expect(cleanDeviceName('x'.repeat(80))?.length).toBe(32);
  });

  it('drops the oldest phone first when the list is full, never a watch while a phone is left', () => {
    let list: RemotePairing[] = [pairing(1)];
    for (let index = 2; index <= MAX_PAIRINGS; index += 1) list = upsertPairing(list, pairing(index, 'phone'));
    expect(list).toHaveLength(MAX_PAIRINGS);
    list = upsertPairing(list, pairing(20, 'phone'));
    expect(list).toHaveLength(MAX_PAIRINGS);
    expect(list.some((item) => item.pairingId === pairing(1).pairingId)).toBe(true);
    expect(list.some((item) => item.pairingId === pairing(2).pairingId)).toBe(false);
  });

  it('proves the QR token and refuses a raw secret', () => {
    const hello = helloMessage(NONCE, { role: 'phone', eph: EPH, name: 'iPhone', token: TOKEN });
    expect(parseHandshake(hello)).toEqual(hello);
    expect(verifyHelloProof(TOKEN, NONCE, hello.proof ?? '', EPH)).toBe(true);
    expect(verifyHelloProof('1e'.repeat(16), NONCE, hello.proof ?? '', EPH)).toBe(false);
    const secret = 'cd'.repeat(32);
    const sealed = wrapSecret(TOKEN, 'ee'.repeat(16), NONCE, secret) ?? '';
    expect(sealed).not.toBe(secret);
    expect(secretFromOffer({ v: 1, kind: 'offer', pairingId: 'ee'.repeat(16), sealed }, NONCE, TOKEN)).toBe(secret);
    expect(secretFromOffer({ v: 1, kind: 'offer', pairingId: 'ee'.repeat(16), sealed }, NONCE, null)).toBeNull();
    const plain = { v: 1 as const, kind: 'offer' as const, pairingId: 'ee'.repeat(16), secret };
    expect(secretFromOffer(plain, NONCE, TOKEN)).toBeNull();
    expect(secretFromOffer(plain, NONCE, null)).toBeNull();
    expect(controllerOfferDecision(plain)).toBe('reject-unsealed');
    expect(helloMessage(NONCE, { role: 'watch', eph: EPH })).toMatchObject({ v: 2, kind: 'hello', nonce: NONCE, role: 'watch' });
    expect(readHandshake({ v: 9, kind: 'hello', nonce: NONCE, device: 'phone' })).toEqual({
      ok: false,
      reason: 'version',
      version: 9,
    });
    expect(readHandshake({ v: 1, kind: 'hello', nonce: NONCE, device: 'watch' })).toEqual({
      ok: false,
      reason: 'version',
      version: 1,
    });
  });

  it('answers a too-new hello with the update line and does not hand over the secret', () => {
    const rig = hub();
    rig.tv.startPairing(true);
    rig.queue.flush();
    const code = rig.tv.snapshot.code ?? '';
    const watcher = rig.bus.open(handshakeChannel(code), {
      joined: () => undefined,
      message: () => undefined,
      closed: () => undefined,
    });
    rig.queue.flush();
    watcher.send({ v: 9, kind: 'hello', nonce: NONCE, device: 'phone' });
    rig.queue.flush();
    expect(rig.tv.snapshot.notice).toBe(updateAppMessage('tv'));
    expect(rig.bus.log.at(-1)?.payload).toMatchObject({ kind: 'reject', reason: 'version', device: 'tv' });
    expect(rig.saved).toHaveLength(0);
    expect(JSON.stringify(rig.bus.log)).not.toContain(rig.tv.pairingToken());
  });
});

function hub(stored: RemotePairing[] = []) {
  const queue = new Queue();
  const clock = new Clock();
  const bus = new Bus(queue);
  const saved: RemotePairing[] = [...stored];
  const removed: string[] = [];
  const commands: { line: string; from: RemoteSource }[] = [];
  let devices: RemoteDeviceStatus[] = [];
  const tv = new TvRelay(
    {
      now: () => clock.now,
      randomBytes: counterBytes(5),
      config: CONFIG,
      save: (record) => saved.push(record),
      clear: () => {
        saved.length = 0;
      },
      remove: (id) => removed.push(id),
      open: bus.open,
      schedule: clock.schedule,
    },
    (line, from) => commands.push({ line, from }),
    () => undefined,
    (next) => {
      devices = next;
    },
  );
  tv.start(stored);
  queue.flush();
  return {
    tv,
    bus,
    clock,
    queue,
    saved,
    removed,
    commands,
    get devices() {
      return devices;
    },
  };
}

function peer() {
  const sent: unknown[] = [];
  let closed = false;
  const value: LanPeer = {
    send: (payload) => sent.push(payload),
    close: () => {
      closed = true;
    },
  };
  return {
    value,
    sent,
    get closed() {
      return closed;
    },
  };
}

describe('TV remote hub', () => {
  it('restores every saved controller on start, so phones reconnect after a restart', () => {
    const rig = hub([pairing(1), pairing(2, 'phone'), pairing(3, 'phone')]);
    expect(rig.devices.map((item) => item.device)).toEqual(['watch', 'phone', 'phone']);
    expect(rig.devices.every((item) => item.connected && item.via === 'relay')).toBe(true);
    expect(rig.bus.members(`americana-session-${pairing(2).pairingId}`)).toBe(1);
  });

  it('sends to one controller or all, and reports who sent a command', () => {
    const rig = hub([pairing(1), pairing(2, 'phone')]);
    rig.tv.sendTo(pairing(2).pairingId, '{"v":1,"type":"bye"}\n');
    expect(rig.bus.log.map((entry) => entry.channel)).toEqual([`americana-session-${pairing(2).pairingId}`]);
    rig.tv.send('{"v":1,"type":"bye"}\n');
    expect(rig.bus.log).toHaveLength(3);

    // A phone on the relay sends a signed command.
    const phone = rig.bus.open(`americana-session-${pairing(2).pairingId}`, { joined: () => undefined, message: () => undefined, closed: () => undefined });
    rig.queue.flush();
    phone.send(sealRelay(pairing(2).secret, '{"v":1,"type":"command","id":"a","name":"pause"}', 1, rig.clock.now));
    rig.queue.flush();
    expect(rig.commands).toEqual([
      { line: '{"v":1,"type":"command","id":"a","name":"pause"}', from: { pairingId: pairing(2).pairingId, device: 'phone', via: 'relay' } },
    ]);
  });

  it('requires the QR proof on the local network and seals the offer', () => {
    const rig = hub();
    rig.tv.startPairing(true);
    rig.queue.flush();
    const token = rig.tv.pairingToken() ?? '';
    const stranger = peer();
    const handle = rig.tv.acceptLan(stranger.value);
    handle.receive(helloMessage(NONCE, { role: 'phone', eph: EPH, name: 'Phone' }));
    expect(stranger.sent).toHaveLength(0);

    const phone = peer();
    const lan = rig.tv.acceptLan(phone.value);
    const hello = helloMessage(NONCE, { role: 'phone', eph: EPH, name: 'iPhone', token });
    lan.receive(hello);
    const offer = phone.sent[0] as { pairingId: string; eph?: string; conf?: string; secret?: string; sealed?: string };
    expect(offer.secret).toBeUndefined();
    expect(offer.sealed).toBeUndefined();
    lan.receive(hello);
    expect(phone.sent[1]).toEqual(offer);
    const tvPublic = publicKeyFromHex(offer.eph ?? '');
    const fields = {
      code: rig.tv.snapshot.code ?? '',
      role: 'phone' as const,
      nonce: NONCE,
      controllerPublic: PHONE_KEYS?.publicKey ?? new Uint8Array(),
      tvPublic: tvPublic ?? new Uint8Array(),
      pairingId: offer.pairingId,
      token,
    };
    const derived = PHONE_KEYS && tvPublic ? derivePairKeys(PHONE_KEYS.privateKey, tvPublic, fields) : null;
    expect(derived && confirmTagMatches(derived.macKey, 'offer', pairTranscript(fields), offer.conf ?? '')).toBe(true);
    lan.receive({
      v: 2,
      kind: 'accept',
      pairingId: offer.pairingId,
      nonce: NONCE,
      conf: derived ? confirmTag(derived.macKey, 'accept', pairTranscript(fields)) : '',
    });
    expect(rig.tv.snapshot.pending).toMatchObject({ device: 'phone', name: 'iPhone' });
    expect(rig.saved).toHaveLength(0);
    rig.tv.confirmPending(true);
    expect(rig.saved).toEqual([
      expect.objectContaining({
        pairingId: offer.pairingId,
        device: 'phone',
        name: 'iPhone',
        secret: derived ? hexEncode(derived.sessionSecret) : '',
      }),
    ]);
    expect(JSON.stringify(phone.sent)).not.toContain(rig.saved[0]?.secret);
    expect(rig.devices).toEqual([expect.objectContaining({ connected: true, via: 'lan' })]);

    // Lines for that phone go to its socket, signed and tagged with the pairing.
    rig.tv.send(encodeMessage({ v: 1, type: 'bye' }));
    expect(phone.sent.at(-1)).toMatchObject({ type: 'relay', pid: offer.pairingId });
  });

  it('shows the update line to a version-1 hello and does not send a secret', () => {
    const rig = hub();
    rig.tv.startPairing(true);
    rig.queue.flush();
    const code = rig.tv.snapshot.code ?? '';
    const watcher = rig.bus.open(handshakeChannel(code), {
      joined: () => undefined,
      message: () => undefined,
      closed: () => undefined,
    });
    rig.queue.flush();
    watcher.send({ v: 1, kind: 'hello', nonce: NONCE, device: 'phone' });
    rig.queue.flush();
    expect(rig.tv.snapshot.notice).toBe(updateAppMessage('phone'));
    expect(rig.bus.log.at(-1)?.payload).toMatchObject({ kind: 'reject', reason: 'version', device: 'phone' });
    expect(JSON.stringify(rig.bus.log.at(-1)?.payload)).not.toContain('secret');
    expect(rig.saved).toHaveLength(0);
  });

  it('takes the role from the exchange, rejects a tampered accept, and releases the claim after 15 seconds', () => {
    const rig = hub();
    rig.tv.startPairing(true);
    rig.queue.flush();
    const code = rig.tv.snapshot.code ?? '';
    const watcher = rig.bus.open(handshakeChannel(code), {
      joined: () => undefined,
      message: () => undefined,
      closed: () => undefined,
    });
    rig.queue.flush();
    watcher.send({ ...helloMessage(NONCE, { role: 'watch', eph: EPH, name: 'Wrist' }), device: 'phone' });
    rig.queue.flush();
    const offers = () => rig.bus.log.map((entry) => entry.payload).filter((payload) => (payload as { kind?: string }).kind === 'offer') as {
      pairingId: string;
      eph?: string;
      secret?: string;
    }[];
    const first = offers().at(-1);
    expect(first?.secret).toBeUndefined();
    watcher.send({ v: 2, kind: 'accept', pairingId: first?.pairingId, nonce: NONCE, conf: 'ab'.repeat(32) });
    rig.queue.flush();
    expect(rig.saved).toHaveLength(0);
    expect(rig.tv.snapshot.pending).toBeFalsy();
    rig.clock.advance(PAIRING_CLAIM_MS, () => rig.queue.flush());
    const secondNonce = 'cd'.repeat(16);
    watcher.send({ ...helloMessage(secondNonce, { role: 'phone', eph: EPH, name: 'iPhone' }), device: 'watch' });
    rig.queue.flush();
    const next = offers().at(-1);
    expect(next?.secret).toBeUndefined();
    expect(next?.pairingId).toBe(first?.pairingId);
    expect(next?.eph).not.toBe(first?.eph);
    const tvPublic = publicKeyFromHex(next?.eph ?? '');
    const fields = {
      code,
      role: 'phone' as const,
      nonce: secondNonce,
      controllerPublic: PHONE_KEYS?.publicKey ?? new Uint8Array(),
      tvPublic: tvPublic ?? new Uint8Array(),
      pairingId: next?.pairingId ?? '',
      token: null,
    };
    const derived = PHONE_KEYS && tvPublic ? derivePairKeys(PHONE_KEYS.privateKey, tvPublic, fields) : null;
    watcher.send({
      v: 2,
      kind: 'accept',
      pairingId: next?.pairingId,
      nonce: secondNonce,
      conf: derived ? confirmTag(derived.macKey, 'accept', pairTranscript(fields)) : '',
    });
    rig.queue.flush();
    rig.tv.confirmPending(true);
    expect(rig.saved[0]).toMatchObject({ device: 'phone', name: 'iPhone', proto: 2 });
    expect(rig.saved[0]?.device).not.toBeUndefined();
    expect(rig.saved[0]?.secret).toBe(derived ? hexEncode(derived.sessionSecret) : '');
    expect(JSON.stringify(offers())).not.toContain(rig.saved[0]?.secret);
  });

  it('retires a code after too many hellos', () => {
    const rig = hub();
    rig.tv.startPairing(true);
    rig.queue.flush();
    const code = rig.tv.snapshot.code ?? '';
    const watcher = rig.bus.open(handshakeChannel(code), {
      joined: () => undefined,
      message: () => undefined,
      closed: () => undefined,
    });
    rig.queue.flush();
    for (let attempt = 0; attempt < PAIRING_ATTEMPT_LIMIT; attempt += 1) {
      const nonce = attempt.toString(16).padStart(2, '0').repeat(16);
      watcher.send(helloMessage(nonce, { role: 'watch', eph: EPH }));
      rig.queue.flush();
      watcher.send({ v: 2, kind: 'accept', pairingId: 'ff'.repeat(16), nonce, conf: 'aa'.repeat(32) });
      rig.queue.flush();
      rig.clock.advance(PAIRING_CLAIM_MS, () => rig.queue.flush());
    }
    const retired = rig.tv.snapshot.code;
    watcher.send(helloMessage('ee'.repeat(16), { role: 'watch', eph: EPH }));
    rig.queue.flush();
    expect(rig.tv.snapshot.notice).toBe(PAIRING_ATTEMPT_MESSAGE);
    expect(rig.tv.snapshot.code).toMatch(/^\d{6}$/);
    expect(rig.tv.snapshot.code).not.toBe(retired);
    expect(rig.saved).toHaveLength(0);
  });

  it('stops showing a code without dropping paired controllers', () => {
    const rig = hub([pairing(2, 'phone')]);
    rig.tv.startPairing(true);
    rig.queue.flush();
    expect(rig.tv.snapshot.code).toMatch(/^\d{6}$/);
    rig.tv.stopPairing();
    rig.queue.flush();
    expect(rig.tv.snapshot).toMatchObject({ code: null, phase: 'connected', paired: true });
  });

  it('forgets one phone, tells it, and keeps the rest', () => {
    const rig = hub([pairing(1), pairing(2, 'phone')]);
    rig.tv.forget(pairing(2).pairingId);
    rig.clock.advance(1000, () => rig.queue.flush());
    rig.queue.flush();
    expect(rig.removed).toEqual([pairing(2).pairingId]);
    expect(rig.devices.map((item) => item.pairingId)).toEqual([pairing(1).pairingId]);
    expect(rig.bus.log.at(-1)?.channel).toBe(`americana-session-${pairing(2).pairingId}`);
    expect(rig.bus.members(`americana-session-${pairing(2).pairingId}`)).toBe(0);
  });

  it('forgets a phone that says bye, and ignores an unsigned bye', () => {
    const rig = hub([pairing(2, 'phone')]);
    const channel = `americana-session-${pairing(2).pairingId}`;
    const phone = rig.bus.open(channel, { joined: () => undefined, message: () => undefined, closed: () => undefined });
    rig.queue.flush();
    phone.send({ v: 1, type: 'relay', seq: 1, ts: rig.clock.now, body: '{"v":1,"type":"bye"}', mac: '00'.repeat(32) });
    rig.queue.flush();
    expect(rig.devices).toHaveLength(1);
    phone.send(sealRelay(pairing(2).secret, '{"v":1,"type":"bye"}', 2, rig.clock.now));
    rig.queue.flush();
    expect(rig.devices).toHaveLength(0);
    expect(rig.removed).toEqual([pairing(2).pairingId]);
  });

  it('still accepts the single record the watch-only build saved', () => {
    const rig = hub();
    rig.tv.stop();
    const again = new TvRelay(
      {
        now: () => rig.clock.now,
        randomBytes: counterBytes(9),
        config: CONFIG,
        save: () => undefined,
        clear: () => undefined,
        open: rig.bus.open,
        schedule: rig.clock.schedule,
      },
      () => undefined,
      () => undefined,
    );
    again.start(pairing(4));
    rig.queue.flush();
    expect(again.devices()).toEqual([expect.objectContaining({ device: 'watch', connected: true })]);
  });
});
