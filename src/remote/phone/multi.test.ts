import { describe, expect, it } from 'vitest';

import { decodeMessage, encodeMessage, type RemoteState } from '../protocol';
import type { RemotePairing } from '../relay/pairing';
import { TvRelay, type RelaySnapshot, type RemoteSource } from '../relay/session';
import { Clock, counterBytes, LanNet, Queue } from '../testing/rig';

import { PhoneRemote, type PhoneRemoteSnapshot } from './client';
import type { PhonePairing } from './storage';

const TV1 = '192.168.1.20:47820';
const TV2 = '192.168.1.21:47820';
const OFFSET1 = 1_000;
const OFFSET2 = 1_040;

function state(seq: number, patch: Partial<RemoteState> = {}): RemoteState {
  return {
    v: 1,
    type: 'state',
    seq,
    phase: 'idle',
    running: false,
    paused: false,
    timeText: '01:00',
    phaseText: 'READY',
    roundText: 'Round 1 of 1',
    round: 0,
    totalRounds: 1,
    primary: 'start',
    canReset: false,
    active: true,
    sync: true,
    ...patch,
  };
}

function gym() {
  const queue = new Queue();
  const clock = new Clock();
  const net = new LanNet(queue);
  const tv2Sockets: { close: () => void }[] = [];

  const makeTv = (seed: number, endpoint: string) => {
    const saved: RemotePairing[] = [];
    const commands: { line: string; from: RemoteSource }[] = [];
    let snapshot: RelaySnapshot = { phase: 'off', code: null, expiresAt: null, paired: false };
    const tv = new TvRelay(
      {
        now: () => clock.now,
        randomBytes: counterBytes(seed),
        config: null,
        save: (pairing) => {
          const at = saved.findIndex((item) => item.pairingId === pairing.pairingId);
          if (at >= 0) saved.splice(at, 1);
          saved.push(pairing);
        },
        clear: () => {
          saved.length = 0;
        },
        remove: (pairingId) => {
          const at = saved.findIndex((item) => item.pairingId === pairingId);
          if (at >= 0) saved.splice(at, 1);
        },
        open: () => ({ send: () => undefined, close: () => undefined }),
        schedule: clock.schedule,
      },
      (line, from) => commands.push({ line, from }),
      (next) => {
        snapshot = next;
      },
      () => undefined,
    );
    net.listen(endpoint, (peer) => tv.acceptLan(peer));
    return {
      tv,
      saved,
      commands,
      get snapshot() {
        return snapshot;
      },
    };
  };

  const first = makeTv(3, TV1);
  const second = makeTv(8, TV2);
  let phoneList: PhonePairing[] = [];
  let phoneSnapshot: PhoneRemoteSnapshot | null = null;
  const phone = new PhoneRemote(
    {
      now: () => clock.now,
      randomBytes: counterBytes(7),
      config: null,
      deviceName: 'iPhone',
      open: () => ({ send: () => undefined, close: () => undefined }),
      connectLan: (host, port, listener) => {
        const socket = net.connect(host, port, listener);
        if (`${host}:${port}` === TV2) tv2Sockets.push(socket);
        return socket;
      },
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

  const flush = () => queue.flush();
  const pair = (side: typeof first, endpoint: string, options?: { pong?: boolean }) => {
    side.tv.start([]);
    side.tv.startPairing(true);
    flush();
    const code = side.snapshot.code;
    if (!code) throw new Error('no code');
    const [host, port] = endpoint.split(':');
    phone.pair({ code, token: side.tv.pairingToken(), lan: { host: host ?? '', port: Number(port) } });
    flush();
    side.tv.confirmPending(true);
    flush();
    const pairingId = side.saved[0]?.pairingId ?? '';
    if (options?.pong === false) return pairingId;
    const ping = [...side.commands].reverse().map((item) => decodeMessage(item.line)).find((item) => item?.type === 'ping');
    if (!ping || ping.type !== 'ping') throw new Error('no ping');
    const offset = endpoint === TV1 ? OFFSET1 : OFFSET2;
    side.tv.sendTo(
      pairingId,
      encodeMessage({ v: 1, type: 'pong', id: ping.id, echo: ping.t, recv: ping.t + offset, t: ping.t + offset }),
    );
    flush();
    return pairingId;
  };

  return {
    clock,
    net,
    first,
    second,
    phone,
    phoneList: () => phoneList,
    get phoneSnapshot(): PhoneRemoteSnapshot {
      if (!phoneSnapshot) throw new Error('phone has not emitted');
      return phoneSnapshot;
    },
    flush,
    pair,
    dropSecond() {
      net.unlisten(TV2);
      for (const socket of tv2Sockets) socket.close();
      flush();
    },
    restoreSecond() {
      net.listen(TV2, (peer) => second.tv.acceptLan(peer));
      clock.advance(1000, flush);
      flush();
    },
  };
}

describe('several TVs', () => {
  it('fans a command out with each TV clock, and an offline TV does not block the other', () => {
    const g = gym();
    g.pair(g.first, TV1);
    g.clock.advance(1, g.flush);
    g.pair(g.second, TV2);
    expect(g.phoneList()).toHaveLength(2);
    expect(g.phoneSnapshot.tvs.map((tv) => tv.status)).toEqual(['connected', 'connected']);

    g.first.commands.length = 0;
    g.second.commands.length = 0;
    expect(g.phone.command('start')).toBe(true);
    g.flush();
    const start1 = decodeMessage(g.first.commands.at(-1)?.line ?? '');
    const start2 = decodeMessage(g.second.commands.at(-1)?.line ?? '');
    expect(start1).toMatchObject({ type: 'command', name: 'start' });
    expect(start2).toMatchObject({ type: 'command', name: 'start' });
    if (start1?.type !== 'command' || start2?.type !== 'command') throw new Error('start missing');
    expect(start1.at).toBeTypeOf('number');
    expect(start2.at).toBeTypeOf('number');
    expect((start1.at ?? 0) - OFFSET1).toBe((start2.at ?? 0) - OFFSET2);
    expect(Math.abs((start1.at ?? 0) - OFFSET1 - ((start2.at ?? 0) - OFFSET2))).toBeLessThan(100);

    g.dropSecond();
    const missed = g.second.commands.length;
    expect(g.phone.command('pause')).toBe(true);
    g.flush();
    expect(g.second.commands).toHaveLength(missed);
    expect(decodeMessage(g.first.commands.at(-1)?.line ?? '')).toMatchObject({ name: 'pause' });
    expect(g.phoneSnapshot.tvs.map((tv) => tv.status)).toEqual(['connected', 'connecting']);

    g.first.commands.length = 0;
    expect(g.phone.sendBeat(1_700_000_000_000, 120)).toBe(true);
    g.flush();
    expect(decodeMessage(g.first.commands.at(-1)?.line ?? '')).toEqual({ v: 1, type: 'beat', t: 1_700_000_000_000 + OFFSET1, bpm: 120 });
    expect(g.second.commands).toHaveLength(missed);
  });

  it('adopts the phone session when an offline TV reconnects', () => {
    const g = gym();
    g.pair(g.first, TV1);
    g.clock.advance(1, g.flush);
    g.pair(g.second, TV2);
    expect(g.phone.command('start')).toBe(true);
    g.flush();
    g.clock.advance(4_000, g.flush);
    g.dropSecond();
    expect(g.phone.command('pause')).toBe(true);
    g.flush();
    const pausedAt = g.clock.now;
    g.second.commands.length = 0;
    g.restoreSecond();
    const lines = g.second.commands.map((item) => decodeMessage(item.line));
    const adopt = lines.find((item) => item?.type === 'command' && item.name === 'adopt');
    expect(adopt).toMatchObject({
      type: 'command',
      name: 'adopt',
      running: false,
      paused: true,
      elapsedMs: 4_000,
      at: pausedAt + OFFSET2,
    });
    expect(lines.some((item) => item?.type === 'command' && item.name === 'start')).toBe(false);
  });

  it('lets the watch on the lead TV move the other TVs', () => {
    const g = gym();
    const lead = g.pair(g.first, TV1);
    g.clock.advance(1, g.flush);
    g.pair(g.second, TV2);
    const wall = g.clock.now + OFFSET1;
    g.first.tv.sendTo(lead, encodeMessage(state(1, { wall, elapsedMs: 0, tvName: 'Northside' })));
    g.flush();
    expect(g.phoneSnapshot.tvs[0]?.name).toBe('Northside');
    g.second.commands.length = 0;
    const before = g.first.commands.length;
    g.first.tv.sendTo(
      lead,
      encodeMessage(state(2, { running: true, paused: false, primary: 'pause', phase: 'work', wall, elapsedMs: 0, echo: 'watch-1' })),
    );
    g.flush();
    expect(g.first.commands).toHaveLength(before);
    expect(g.second.commands.map((item) => decodeMessage(item.line))).toContainEqual(
      expect.objectContaining({ type: 'command', name: 'adopt', running: true, paused: false, elapsedMs: 0 }),
    );
  });

  it('does not send adopt to an older TV that has not learned the shared clock', () => {
    const g = gym();
    const pairingId = g.pair(g.first, TV1, { pong: false });
    g.first.tv.sendTo(pairingId, encodeMessage(state(1, { sync: undefined, running: true, paused: false, primary: 'pause', phase: 'work' })));
    g.flush();
    g.net.unlisten(TV1);
    for (const socket of g.net.sockets) socket.close();
    g.flush();
    g.first.commands.length = 0;
    g.net.listen(TV1, (peer) => g.first.tv.acceptLan(peer));
    g.clock.advance(1_000, g.flush);
    g.flush();
    const lines = g.first.commands.map((item) => decodeMessage(item.line));
    expect(lines.some((item) => item?.type === 'command' && item.name === 'sync')).toBe(true);
    expect(lines.some((item) => item?.type === 'command' && item.name === 'adopt')).toBe(false);
  });
});
