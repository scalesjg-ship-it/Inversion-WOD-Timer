import { describe, expect, it } from 'vitest';

import { decodeMessage, encodeMessage, presetsMessage, type RemoteState } from '../protocol';
import { PAIRING_CODE_MESSAGE, type RemotePairing } from '../relay/pairing';
import { TvRelay, type RelaySnapshot, type RemoteDeviceStatus, type RemoteSource } from '../relay/session';
import { Bus, Clock, counterBytes, LanNet, Queue } from '../testing/rig';

import {
  LAN_CONNECT_MS,
  OFFER_WAIT_MS,
  PHONE_SCAN_INSTEAD_MESSAGE,
  PHONE_SILENT_MESSAGE,
  PHONE_UNPAIRED_MESSAGE,
  PhoneRemote,
  SILENT_TV_MS,
  type PhoneRemoteSnapshot,
} from './client';
import type { PhonePairing } from './storage';

const CONFIG = { url: 'https://example.supabase.co', anonKey: 'anon-key-value-1234567890' };
const TV_LAN = '192.168.1.20:47820';

function state(seq: number, patch: Partial<RemoteState> = {}): RemoteState {
  return {
    v: 1,
    type: 'state',
    seq,
    phase: 'work',
    running: true,
    paused: false,
    timeText: '02:41',
    phaseText: 'WORK',
    roundText: 'Round 2 of 5',
    round: 2,
    totalRounds: 5,
    primary: 'pause',
    canReset: true,
    active: true,
    canSeek: true,
    canStep: true,
    color: '#FF4D2E',
    label: 'Boxing',
    ...patch,
  };
}

function world(options: { relay?: boolean; lan?: boolean } = {}) {
  const queue = new Queue();
  const clock = new Clock();
  const bus = new Bus(queue);
  const net = new LanNet(queue);
  const config = options.relay === false ? null : CONFIG;

  const tvSaved: RemotePairing[] = [];
  const tvCommands: { line: string; from: RemoteSource }[] = [];
  let tvSnapshot: RelaySnapshot = { phase: 'off', code: null, expiresAt: null, paired: false };
  let tvDevices: RemoteDeviceStatus[] = [];
  const makeTv = () =>
    new TvRelay(
      {
        now: () => clock.now,
        randomBytes: counterBytes(3),
        config,
        save: (pairing) => {
          const at = tvSaved.findIndex((item) => item.pairingId === pairing.pairingId);
          if (at >= 0) tvSaved.splice(at, 1);
          tvSaved.push(pairing);
        },
        clear: () => {
          tvSaved.length = 0;
        },
        remove: (pairingId) => {
          const at = tvSaved.findIndex((item) => item.pairingId === pairingId);
          if (at >= 0) tvSaved.splice(at, 1);
        },
        open: bus.open,
        schedule: clock.schedule,
      },
      (line, from) => tvCommands.push({ line, from }),
      (next) => {
        tvSnapshot = next;
      },
      (next) => {
        tvDevices = next;
      },
    );
  let tv = makeTv();
  if (options.lan !== false) net.listen(TV_LAN, (peer) => tv.acceptLan(peer));

  let phoneList: PhonePairing[] = [];
  let phoneSnapshot: PhoneRemoteSnapshot | null = null;
  const makePhone = (seed = 7) =>
    new PhoneRemote(
      {
        now: () => clock.now,
        randomBytes: counterBytes(seed),
        config,
        deviceName: 'iPhone',
        open: bus.open,
        connectLan: net.connect,
        schedule: clock.schedule,
        save: (tvs) => {
          phoneList = tvs.map((tv) => ({ ...tv }));
        },
        clear: () => {
          phoneList = [];
        },
      },
      (next) => {
        phoneSnapshot = next;
      },
    );
  let phone = makePhone();

  const flush = () => queue.flush();
  return {
    queue,
    clock,
    bus,
    net,
    flush,
    get tv() {
      return tv;
    },
    get phone() {
      return phone;
    },
    tvSaved,
    tvCommands,
    get tvSnapshot() {
      return tvSnapshot;
    },
    get tvDevices() {
      return tvDevices;
    },
    get phoneSaved() {
      return phoneList[0] ?? null;
    },
    get phoneSnapshot(): PhoneRemoteSnapshot {
      if (!phoneSnapshot) throw new Error('phone has not emitted');
      return phoneSnapshot;
    },
    /** Simulate both apps restarting with what they saved. */
    restart() {
      tv.stop();
      phone.stop();
      tv = makeTv();
      phone = makePhone(11);
      tv.start([...tvSaved]);
      phone.start(phoneList.map((tv) => ({ ...tv })));
      flush();
    },
    advance(ms: number) {
      clock.advance(ms, flush);
      flush();
    },
    showCode() {
      tv.start([...tvSaved]);
      tv.startPairing(true);
      flush();
      const code = tvSnapshot.code;
      if (!code) throw new Error('no code');
      return { code, token: tv.pairingToken() };
    },
    allow() {
      tv.confirmPending(true);
      flush();
    },
  };
}

describe('phone remote pairing', () => {
  it('pairs from the QR code over the local network and controls the TV there', () => {
    const w = world();
    const { code, token } = w.showCode();
    expect(token).toMatch(/^[0-9a-f]{32}$/);
    w.phone.pair({ code, token, lan: { host: '192.168.1.20', port: 47820 } });
    w.flush();
    const offerBefore = w.net.fromTv.find((frame) => (frame as { kind?: string }).kind === 'offer') as Record<string, unknown>;
    expect(offerBefore.secret).toBeUndefined();
    expect(offerBefore.sealed).toBeUndefined();
    expect(offerBefore.eph).toMatch(/^[0-9a-f]{64}$/);
    expect(offerBefore.conf).toMatch(/^[0-9a-f]{64}$/);
    w.allow();

    expect(w.phoneSnapshot.status).toBe('connected');
    expect(w.phoneSnapshot.via).toBe('lan');
    expect(w.tvSaved).toHaveLength(1);
    expect(w.tvSaved[0]).toMatchObject({ device: 'phone', name: 'iPhone' });
    expect(w.phoneSaved).toMatchObject({ pairingId: w.tvSaved[0]?.pairingId, secret: w.tvSaved[0]?.secret, lan: TV_LAN });
    expect(w.tvSnapshot.code).toBeNull();

    expect(JSON.stringify(w.net.fromTv)).not.toContain(w.tvSaved[0]?.secret);

    // The phone asked for a sync; the TV routes the command with its source.
    expect(w.tvCommands.map((item) => decodeMessage(item.line))).toContainEqual(
      expect.objectContaining({ type: 'command', name: 'sync' }),
    );
    const pairingId = w.tvSaved[0]?.pairingId ?? '';
    expect(w.tvDevices).toEqual([
      expect.objectContaining({ pairingId, device: 'phone', connected: true, via: 'lan' }),
    ]);

    w.tv.sendTo(pairingId, encodeMessage(state(5)));
    w.tv.sendTo(pairingId, encodeMessage(presetsMessage(6, [{ id: 'builtin:boxing', name: 'Boxing', detail: '3:00 on' }])));
    w.flush();
    expect(w.phoneSnapshot.state).toMatchObject({ timeText: '02:41', color: '#FF4D2E', canStep: true });
    expect(w.phoneSnapshot.presets).toEqual([{ id: 'builtin:boxing', name: 'Boxing', detail: '3:00 on' }]);

    expect(w.phone.command('pause')).toBe(true);
    expect(w.phone.command('preset', 'builtin:boxing')).toBe(true);
    w.flush();
    const sent = w.tvCommands.slice(-2);
    expect(sent.map((item) => decodeMessage(item.line))).toEqual([
      expect.objectContaining({ name: 'pause' }),
      expect.objectContaining({ name: 'preset', presetId: 'builtin:boxing' }),
    ]);
    expect(sent.every((item) => item.from.via === 'lan' && item.from.device === 'phone')).toBe(true);
    // Nothing went through the relay session while the LAN was up.
    expect(w.bus.log.filter((entry) => entry.channel.startsWith('americana-session-'))).toHaveLength(0);
  });

  it('falls back to the relay when the TV is not on this Wi-Fi, still with a sealed secret', () => {
    const w = world({ lan: false });
    const { code, token } = w.showCode();
    w.phone.pair({ code, token, lan: { host: '192.168.1.20', port: 47820 } });
    w.flush();
    expect(w.phoneSnapshot.status).toBe('pairing');
    w.advance(LAN_CONNECT_MS);
    const offer = w.bus.log.find((entry) => (entry.payload as { kind?: string }).kind === 'offer')?.payload as Record<string, unknown>;
    expect(offer.secret).toBeUndefined();
    expect(offer.sealed).toBeUndefined();
    expect(offer.conf).toMatch(/^[0-9a-f]{64}$/);
    w.allow();
    expect(w.tvSaved).toHaveLength(1);
    w.advance(1000);
    expect(w.phoneSnapshot).toMatchObject({ status: 'connected', via: 'relay' });
    expect(w.phone.command('seekForward')).toBe(true);
    w.flush();
    expect(w.tvCommands.at(-1)?.from.via).toBe('relay');
    expect(decodeMessage(w.tvCommands.at(-1)?.line ?? '')).toMatchObject({ name: 'seekForward' });
  });

  it('pairs from a typed code over the relay with the watch-compatible offer', () => {
    const w = world();
    const { code } = w.showCode();
    w.phone.pair({ code, token: null, lan: null });
    w.flush();
    const offer = w.bus.log.find((entry) => (entry.payload as { kind?: string }).kind === 'offer')?.payload as Record<string, unknown>;
    expect(offer.secret).toBeUndefined();
    expect(offer.eph).toMatch(/^[0-9a-f]{64}$/);
    w.allow();
    expect(JSON.stringify(offer)).not.toContain(w.tvSaved[0]?.secret);
    w.advance(1000);
    expect(w.phoneSnapshot).toMatchObject({ status: 'connected', via: 'relay' });
    expect(w.phoneSaved?.lan).toBeUndefined();
  });

  it('says the code was not accepted when no TV answers', () => {
    const w = world();
    w.showCode();
    w.phone.pair({ code: '000000', token: null, lan: null });
    w.flush();
    w.advance(OFFER_WAIT_MS);
    expect(w.phoneSnapshot).toMatchObject({ status: 'unpaired', message: PAIRING_CODE_MESSAGE });
    expect(w.tvSaved).toHaveLength(0);
  });

  it('explains that a typed code needs the relay when this build has no keys', () => {
    const w = world({ relay: false });
    const { code } = w.showCode();
    w.phone.pair({ code, token: null, lan: null });
    w.flush();
    expect(w.phoneSnapshot).toMatchObject({ status: 'unpaired', message: PHONE_SCAN_INSTEAD_MESSAGE });
  });

  it('pairs over Wi-Fi alone when this build has no relay keys', () => {
    const w = world({ relay: false });
    const { code, token } = w.showCode();
    w.phone.pair({ code, token, lan: { host: '192.168.1.20', port: 47820 } });
    w.flush();
    w.allow();
    expect(w.phoneSnapshot).toMatchObject({ status: 'connected', via: 'lan' });
    expect(w.bus.log).toHaveLength(0);
  });

  it('refuses a QR proof made with the wrong token', () => {
    const w = world();
    const { code } = w.showCode();
    w.phone.pair({ code, token: 'ab'.repeat(16), lan: { host: '192.168.1.20', port: 47820 } });
    w.flush();
    w.advance(LAN_CONNECT_MS + OFFER_WAIT_MS);
    expect(w.tvSaved).toHaveLength(0);
    expect(w.phoneSnapshot.status).toBe('unpaired');
  });
});

describe('phone remote session', () => {
  function paired() {
    const w = world();
    const { code, token } = w.showCode();
    w.phone.pair({ code, token, lan: { host: '192.168.1.20', port: 47820 } });
    w.flush();
    w.allow();
    w.advance(1000);
    return { w, pairingId: w.tvSaved[0]?.pairingId ?? '' };
  }

  it('keeps several phones, sends each its own lines, and unpairs one from the TV', () => {
    const { w, pairingId: first } = paired();
    const second = new PhoneRemote(
      {
        now: () => w.clock.now,
        randomBytes: counterBytes(23),
        config: CONFIG,
        deviceName: 'Android phone',
        open: w.bus.open,
        connectLan: w.net.connect,
        schedule: w.clock.schedule,
        save: () => undefined,
        clear: () => undefined,
      },
      () => undefined,
    );
    w.tv.startPairing(true);
    w.flush();
    second.pair({ code: w.tvSnapshot.code ?? '', token: w.tv.pairingToken(), lan: null });
    w.flush();
    w.allow();
    w.advance(1000);
    expect(w.tvSaved.map((item) => item.name)).toEqual(['iPhone', 'Android phone']);
    expect(w.tvDevices.filter((item) => item.connected)).toHaveLength(2);

    w.tv.forget(first);
    w.flush();
    expect(w.phoneSnapshot).toMatchObject({ status: 'unpaired', message: PHONE_UNPAIRED_MESSAGE });
    expect(w.phoneSaved).toBeNull();
    expect(w.tvSaved.map((item) => item.name)).toEqual(['Android phone']);
    expect(second.snapshot.status).toBe('connected');
  });

  it('unpairs from the phone and the TV forgets it', () => {
    const { w } = paired();
    w.phone.unpair();
    w.flush();
    expect(w.tvSaved).toHaveLength(0);
    expect(w.tvDevices).toHaveLength(0);
    expect(w.phoneSaved).toBeNull();
    expect(w.phoneSnapshot.status).toBe('unpaired');
  });

  it('reconnects after both apps restart, on the LAN first', () => {
    const { w, pairingId } = paired();
    w.restart();
    expect(w.phoneSnapshot).toMatchObject({ status: 'connected', via: 'lan' });
    expect(w.tvDevices).toEqual([expect.objectContaining({ pairingId, connected: true })]);
    w.tv.sendTo(pairingId, encodeMessage(state(40)));
    w.flush();
    expect(w.phoneSnapshot.state?.seq).toBe(40);
  });

  it('moves to the relay when the Wi-Fi link drops, and back when the TV reports a new address', () => {
    const { w, pairingId } = paired();
    w.net.unlisten(TV_LAN);
    for (const socket of w.net.sockets) socket.close();
    w.flush();
    expect(w.phoneSnapshot).toMatchObject({ status: 'connected', via: 'relay' });
    expect(w.phone.command('nextRound')).toBe(true);
    w.flush();
    expect(w.tvCommands.at(-1)?.from.via).toBe('relay');

    // The TV came back on another port and says so in its state.
    w.net.listen('192.168.1.20:50000', (peer) => w.tv.acceptLan(peer));
    w.tv.send(encodeMessage(state(50, { lan: '192.168.1.20:50000' })));
    w.flush();
    expect(w.phoneSaved?.lan).toBe('192.168.1.20:50000');
    expect(w.phoneSnapshot.via).toBe('lan');
    expect(w.tvDevices).toEqual([expect.objectContaining({ pairingId, via: 'lan' })]);
  });

  it('drops a replayed command and a forged one', () => {
    const { w } = paired();
    const before = w.tvCommands.length;
    w.phone.command('pause');
    w.flush();
    const frame = w.net.fromPhone.at(-1) as Record<string, unknown>;
    expect(w.tvCommands).toHaveLength(before + 1);
    const handle = w.tv.acceptLan({ send: () => undefined, close: () => undefined });
    handle.receive(frame);
    handle.receive({ ...frame, seq: 999, mac: 'ab'.repeat(32) });
    expect(w.tvCommands).toHaveLength(before + 1);
  });

  it('tells the coach when a paired TV stops answering', () => {
    const { w } = paired();
    w.net.unlisten(TV_LAN);
    w.tv.stop();
    for (const socket of w.net.sockets) socket.close();
    w.flush();
    w.phone.command('sync');
    w.advance(SILENT_TV_MS);
    expect(w.phoneSnapshot.message).toBe(PHONE_SILENT_MESSAGE);
  });

  it('sends beat timing and drops a second tick inside the same quarter second', () => {
    const { w } = paired();
    w.tvCommands.length = 0;
    expect(w.phone.sendBeat(1_700_000_000_000, 126)).toBe(true);
    expect(w.phone.sendBeat(1_700_000_000_100, 126)).toBe(false);
    w.flush();
    expect(w.tvCommands.map((item) => decodeMessage(item.line))).toEqual([
      { v: 1, type: 'beat', t: 1_700_000_000_000, bpm: 126 },
    ]);
    w.advance(250);
    expect(w.phone.sendBeat(1_700_000_000_400, 126)).toBe(true);
    expect(w.phone.sendBeat(10, 400)).toBe(false);
  });
});
