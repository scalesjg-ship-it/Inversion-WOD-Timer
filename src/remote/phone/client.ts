/**
 * Phone side of remote control. One phone pairs with one TV.
 *
 * Pairing: a QR scan carries the code, a one-time token, and the TV's local
 * address. The phone tries the local network first and falls back to the
 * Realtime relay. A typed code uses the relay only.
 *
 * After pairing the phone keeps the relay session open and also connects to
 * the TV's local port when it knows it. Commands go over the local network
 * when that socket is up, otherwise over the relay. Every line is signed with
 * the pairing secret, exactly as the Apple Watch signs its lines.
 */

import {
  decodeMessage,
  encodeMessage,
  REMOTE_MAX_REPS,
  type RemoteCommandName,
  type RemotePresetItem,
  type RemoteState,
} from '../protocol';
import { openRelay, sealRelay } from '../relay/envelope';
import { hexEncode } from '../relay/crypto';
import {
  acceptMessage,
  handshakeChannel,
  helloMessage,
  parseHandshake,
  PAIRING_CODE_MESSAGE,
  PAIRING_NETWORK_MESSAGE,
  relayBackoffMs,
  secretFromOffer,
  sessionChannel,
} from '../relay/pairing';
import type { RealtimeListener, RelayConfig } from '../relay/realtime';
import type { RelayLink } from '../relay/session';
import { parseLanEndpoint } from '../lan/framing';
import type { RemotePairTarget } from '../pairLink';

import type { PhonePairing } from './storage';

export type PhoneStatus = 'unpaired' | 'pairing' | 'connecting' | 'connected' | 'offline';

export interface PhoneRemoteSnapshot {
  status: PhoneStatus;
  via: 'lan' | 'relay' | null;
  /** Shown under the controls. Null when there is nothing to say. */
  message: string | null;
  state: RemoteState | null;
  presets: RemotePresetItem[];
  /** Last answer from the TV, so a refused command can say "Not now". */
  lastAck: { id: string; ok: boolean } | null;
}

export interface LanSocketListener {
  connected: () => void;
  message: (payload: unknown) => void;
  closed: () => void;
}

export interface LanSocket {
  send: (payload: unknown) => void;
  close: () => void;
}

export interface PhoneRemoteDeps {
  now: () => number;
  randomBytes: (count: number) => Uint8Array;
  config: RelayConfig | null;
  deviceName: string;
  open: (channel: string, listener: RealtimeListener) => RelayLink;
  connectLan: (host: string, port: number, listener: LanSocketListener) => LanSocket;
  schedule: (ms: number, fn: () => void) => { cancel: () => void };
  save: (pairing: PhonePairing) => void;
  clear: () => void;
}

export const PHONE_UNPAIRED_MESSAGE = 'The TV unpaired this phone. Pair again from Settings → Remote on the TV.';
export const PHONE_NO_ROUTE_MESSAGE = 'This TV is not on this Wi-Fi, and internet pairing is not set up in this build.';
/** A typed code only works over the internet relay. */
export const PHONE_SCAN_INSTEAD_MESSAGE = 'A typed code needs internet pairing, which is not set up in this build. Scan the QR code on the TV instead.';
/** A LAN connect that does not open in this long falls back to the relay. */
export const LAN_CONNECT_MS = 3000;
/** How long the phone waits for the TV's offer before calling the code wrong. */
export const OFFER_WAIT_MS = 12_000;
export const LAN_PING_MS = 20_000;
/** Connected but no clock this long after asking: the TV may have unpaired this phone while it was away. */
export const SILENT_TV_MS = 10_000;
export const PHONE_SILENT_MESSAGE = 'The TV is not answering. If it was unpaired, unpair here and pair again.';
const LAN_RETRY_MAX_MS = 30_000;

const EMPTY: PhoneRemoteSnapshot = { status: 'unpaired', via: null, message: null, state: null, presets: [], lastAck: null };

interface Handshake {
  target: RemotePairTarget;
  nonce: string;
  via: 'lan' | 'relay';
  lan: LanSocket | null;
  link: RelayLink | null;
  timers: { cancel: () => void }[];
  done: boolean;
}

export class PhoneRemote {
  snapshot: PhoneRemoteSnapshot = { ...EMPTY };

  private pairing: PhonePairing | null = null;
  private handshake: Handshake | null = null;
  private relay: RelayLink | null = null;
  private relayJoined = false;
  private relayGen = 0;
  private relayAttempt = 0;
  private relayRetry: { cancel: () => void } | null = null;
  private lan: LanSocket | null = null;
  private lanUp = false;
  private lanGen = 0;
  private lanAttempt = 0;
  private lanRetry: { cancel: () => void } | null = null;
  private ping: { cancel: () => void } | null = null;
  private silence: { cancel: () => void } | null = null;
  private heardAt = 0;
  private seen = new Map<string, number>();
  private seq = 0;
  private stopped = false;
  private lastBeatSent = 0;

  constructor(
    private readonly deps: PhoneRemoteDeps,
    private readonly onChange: (snapshot: PhoneRemoteSnapshot) => void,
  ) {}

  /** Resume a saved pairing after the app starts. */
  start(stored: PhonePairing | null): void {
    if (this.stopped || !stored) {
      this.emit();
      return;
    }
    this.pairing = stored;
    this.update({ status: 'connecting', message: null });
    this.openSession();
  }

  /** Pair from a scanned QR link or a typed code. Replaces any current pairing. */
  pair(target: RemotePairTarget): void {
    if (this.stopped) return;
    this.closeSession();
    this.cancelHandshake();
    this.pairing = null;
    this.update({ status: 'pairing', via: null, message: null, state: null, presets: [], lastAck: null });
    const nonce = hexEncode(this.deps.randomBytes(16));
    if (target.lan && target.token) {
      this.lanHandshake(target, nonce);
      return;
    }
    this.relayHandshake(target, nonce);
  }

  /** Send one command. Returns false when the TV is not reachable right now. */
  command(name: RemoteCommandName, presetId?: string): boolean {
    if (!this.pairing) return false;
    if (name === 'sync') this.watchForSilence();
    const id = hexEncode(this.deps.randomBytes(6));
    const line = encodeMessage(
      name === 'preset' && presetId
        ? { v: 1, type: 'command', id, name, presetId }
        : { v: 1, type: 'command', id, name },
    );
    return this.sendLine(line);
  }

  /** Reps past the last full round, for the TV's finish summary. 0 clears them. */
  setReps(reps: number): boolean {
    if (!this.pairing || !Number.isInteger(reps) || reps < 0 || reps > REMOTE_MAX_REPS) return false;
    const id = hexEncode(this.deps.randomBytes(6));
    return this.sendLine(encodeMessage({ v: 1, type: 'command', id, name: 'setReps', reps }));
  }

  /**
   * Tell the TV a beat happened. Timing only: a timestamp and a tempo.
   * Beats closer than 250ms are dropped so a noisy detector cannot flood the link.
   */
  sendBeat(at: number, bpm: number): boolean {
    if (!this.pairing || !Number.isInteger(at) || at <= 0 || at > 10_000_000_000_000) return false;
    if (!Number.isInteger(bpm) || bpm < 0 || bpm > 220) return false;
    const now = this.deps.now();
    if (now - this.lastBeatSent < 250) return false;
    const sent = this.sendLine(encodeMessage({ v: 1, type: 'beat', t: at, bpm }));
    if (sent) this.lastBeatSent = now;
    return sent;
  }

  /** Forget the TV here and tell it to forget this phone. */
  unpair(): void {
    if (this.stopped) return;
    const told = this.pairing ? this.sendLine(encodeMessage({ v: 1, type: 'bye' })) : false;
    this.cancelHandshake();
    // Let the bye leave before the sockets close.
    this.closeSession(told ? 300 : 0);
    this.pairing = null;
    this.deps.clear();
    this.update({ ...EMPTY });
  }

  /** Cancel a pairing attempt that has not finished. */
  cancelPairing(): void {
    if (!this.handshake) return;
    this.cancelHandshake();
    this.update({ ...EMPTY });
  }

  /** The app came back to the foreground: reconnect now instead of waiting for a backoff. */
  wake(): void {
    if (this.stopped || !this.pairing) return;
    if (!this.lanUp && this.pairing.lan) {
      this.lanRetry?.cancel();
      this.lanRetry = null;
      this.lanAttempt = 0;
      this.openLan();
    }
    if (!this.relayJoined && this.deps.config) {
      this.relayRetry?.cancel();
      this.relayRetry = null;
      this.relayAttempt = 0;
      this.openRelay();
    }
    this.command('sync');
  }

  stop(): void {
    this.stopped = true;
    this.cancelHandshake();
    this.closeSession();
  }

  // Pairing

  private lanHandshake(target: RemotePairTarget, nonce: string): void {
    const lan = target.lan;
    if (!lan) return;
    const hs: Handshake = { target, nonce, via: 'lan', lan: null, link: null, timers: [], done: false };
    this.handshake = hs;
    const fallback = () => {
      if (this.handshake !== hs || hs.done) return;
      try {
        hs.lan?.close();
      } catch {
        // Already gone.
      }
      hs.lan = null;
      for (const timer of hs.timers) timer.cancel();
      hs.timers = [];
      this.relayHandshake(target, nonce);
    };
    hs.timers.push(this.deps.schedule(LAN_CONNECT_MS, fallback));
    const socket = this.deps.connectLan(lan.host, lan.port, {
      connected: () => {
        if (this.handshake !== hs || hs.done) return;
        socket.send(helloMessage(nonce, { name: this.deps.deviceName, token: target.token ?? undefined }));
      },
      message: (payload) => {
        if (hs.done) {
          // Paired over this socket. It now carries the session.
          if (this.lan === socket && this.lanUp) this.onEnvelope(payload);
          return;
        }
        if (this.handshake !== hs) return;
        this.onOffer(hs, payload, (message) => socket.send(message));
      },
      closed: () => {
        if (hs.done) {
          if (this.lan === socket) this.onLanClosed(true);
          return;
        }
        if (this.handshake !== hs) return;
        fallback();
      },
    });
    hs.lan = socket;
  }

  private relayHandshake(target: RemotePairTarget, nonce: string): void {
    if (!this.deps.config) {
      this.handshake = null;
      this.update({ status: 'unpaired', message: target.lan ? PHONE_NO_ROUTE_MESSAGE : PHONE_SCAN_INSTEAD_MESSAGE });
      return;
    }
    const hs: Handshake = this.handshake ?? { target, nonce, via: 'relay', lan: null, link: null, timers: [], done: false };
    hs.via = 'relay';
    this.handshake = hs;
    const hello = () => hs.link?.send(helloMessage(nonce, { name: this.deps.deviceName, token: target.token ?? undefined }));
    hs.link = this.deps.open(handshakeChannel(target.code), {
      joined: () => {
        if (this.handshake !== hs || hs.done) return;
        hello();
        // Broadcast is not stored. A TV still joining misses the first hello.
        hs.timers.push(this.deps.schedule(2000, () => this.handshake === hs && !hs.done && hello()));
        hs.timers.push(this.deps.schedule(5000, () => this.handshake === hs && !hs.done && hello()));
        hs.timers.push(
          this.deps.schedule(OFFER_WAIT_MS, () => {
            if (this.handshake !== hs || hs.done) return;
            this.cancelHandshake();
            this.update({ status: 'unpaired', message: PAIRING_CODE_MESSAGE });
          }),
        );
      },
      message: (payload) => {
        if (this.handshake !== hs || hs.done) return;
        this.onOffer(hs, payload, (message) => hs.link?.send(message));
      },
      closed: () => {
        if (this.handshake !== hs || hs.done) return;
        this.cancelHandshake();
        this.update({ status: 'unpaired', message: PAIRING_NETWORK_MESSAGE });
      },
    });
  }

  private onOffer(hs: Handshake, payload: unknown, reply: (message: unknown) => void): void {
    const message = parseHandshake(payload);
    if (!message || message.kind !== 'offer') return;
    const secret = secretFromOffer(message, hs.nonce, hs.target.token);
    if (!secret) return;
    hs.done = true;
    reply(acceptMessage(message.pairingId, hs.nonce));
    for (const timer of hs.timers) timer.cancel();
    hs.timers = [];
    const lan = hs.target.lan ? `${hs.target.lan.host}:${hs.target.lan.port}` : undefined;
    const record: PhonePairing = { pairingId: message.pairingId, secret, pairedAt: this.deps.now(), ...(lan ? { lan } : {}) };
    this.pairing = record;
    this.deps.save(record);
    this.handshake = null;
    if (hs.via === 'lan' && hs.lan) {
      // The TV bound this socket to the new pairing when it read the accept.
      this.adoptLan(hs.lan);
    } else {
      // Let the accept leave before the channel closes.
      const link = hs.link;
      this.deps.schedule(250, () => link?.close());
    }
    this.update({ status: hs.via === 'lan' ? 'connected' : 'connecting', via: hs.via === 'lan' ? 'lan' : null, message: null });
    this.openSession();
  }

  private cancelHandshake(): void {
    const hs = this.handshake;
    if (!hs) return;
    this.handshake = null;
    hs.done = true;
    for (const timer of hs.timers) timer.cancel();
    hs.timers = [];
    try {
      hs.lan?.close();
    } catch {
      // Already gone.
    }
    hs.link?.close();
  }

  // Session

  private openSession(): void {
    if (!this.pairing) return;
    if (!this.lanUp && this.pairing.lan) this.openLan();
    if (this.deps.config) this.openRelay();
    else if (!this.pairing.lan) this.update({ status: 'offline', message: PHONE_NO_ROUTE_MESSAGE });
    if (this.lanUp) this.command('sync');
  }

  private openRelay(): void {
    const pairing = this.pairing;
    if (!pairing || !this.deps.config) return;
    const gen = ++this.relayGen;
    this.relayJoined = false;
    this.relay = this.deps.open(sessionChannel(pairing.pairingId), {
      joined: () => {
        if (gen !== this.relayGen || this.stopped) return;
        this.relayJoined = true;
        this.relayAttempt = 0;
        this.refreshStatus();
        if (!this.lanUp) this.command('sync');
      },
      message: (payload) => {
        if (gen !== this.relayGen || this.stopped) return;
        this.onEnvelope(payload);
      },
      closed: () => {
        if (gen !== this.relayGen || this.stopped) return;
        this.relay = null;
        this.relayJoined = false;
        this.relayAttempt += 1;
        this.relayRetry?.cancel();
        this.relayRetry = this.deps.schedule(relayBackoffMs(this.relayAttempt), () => {
          this.relayRetry = null;
          if (gen === this.relayGen && this.pairing) this.openRelay();
        });
        this.refreshStatus();
      },
    });
  }

  private openLan(): void {
    const target = parseLanEndpoint(this.pairing?.lan);
    if (!target) return;
    const gen = ++this.lanGen;
    let opened = false;
    const socket = this.deps.connectLan(target.host, target.port, {
      connected: () => {
        if (gen !== this.lanGen || this.stopped) return;
        opened = true;
        this.lanAttempt = 0;
        this.adoptLan(socket);
        this.command('sync');
      },
      message: (payload) => {
        if (gen !== this.lanGen || this.stopped) return;
        this.onEnvelope(payload);
      },
      closed: () => {
        if (gen !== this.lanGen || this.stopped) return;
        this.onLanClosed(opened);
      },
    });
    this.lan = socket;
  }

  /** The local socket dropped. The relay carries commands until it comes back. */
  private onLanClosed(wasOpen: boolean): void {
    if (this.stopped) return;
    this.dropLan();
    this.lanAttempt += 1;
    const wait = wasOpen ? 1000 : Math.min(LAN_RETRY_MAX_MS, 2500 * 2 ** Math.min(this.lanAttempt - 1, 4));
    const gen = ++this.lanGen;
    this.lanRetry?.cancel();
    this.lanRetry = this.deps.schedule(wait, () => {
      this.lanRetry = null;
      if (gen === this.lanGen && this.pairing && !this.stopped) this.openLan();
    });
    this.refreshStatus();
  }

  /** Use a connected socket for this pairing: commands go there and a ping keeps it alive. */
  private adoptLan(socket: LanSocket): void {
    const gen = this.lanGen;
    this.lan = socket;
    this.lanUp = true;
    this.ping?.cancel();
    const tick = () => {
      this.ping = this.deps.schedule(LAN_PING_MS, () => {
        if (gen !== this.lanGen || !this.lanUp) return;
        this.lan?.send({ kind: 'ping' });
        tick();
      });
    };
    tick();
    this.refreshStatus();
  }

  private dropLan(): void {
    this.lanUp = false;
    this.lan = null;
    this.ping?.cancel();
    this.ping = null;
  }

  private closeSession(lingerMs = 0): void {
    this.silence?.cancel();
    this.silence = null;
    this.relayGen += 1;
    this.lanGen += 1;
    this.relayRetry?.cancel();
    this.relayRetry = null;
    this.lanRetry?.cancel();
    this.lanRetry = null;
    const relay = this.relay;
    const lan = this.lan;
    this.relay = null;
    this.relayJoined = false;
    this.dropLan();
    const close = () => {
      relay?.close();
      try {
        lan?.close();
      } catch {
        // Already gone.
      }
    };
    if (lingerMs > 0) this.deps.schedule(lingerMs, close);
    else close();
  }

  private sendLine(line: string): boolean {
    const pairing = this.pairing;
    if (!pairing) return false;
    const body = line.endsWith('\n') ? line.slice(0, -1) : line;
    this.seq += 1;
    const sealed = sealRelay(pairing.secret, body, this.seq, this.deps.now());
    if (!sealed) return false;
    if (this.lanUp && this.lan) {
      this.lan.send({ ...sealed, pid: pairing.pairingId });
      return true;
    }
    if (this.relayJoined && this.relay) {
      this.relay.send(sealed);
      return true;
    }
    return false;
  }

  private onEnvelope(payload: unknown): void {
    const pairing = this.pairing;
    if (!pairing) {
      // Still pairing over this socket: the handshake listener handles it.
      return;
    }
    const body = openRelay(pairing.secret, payload, this.deps.now(), this.seen);
    if (!body) return;
    const message = decodeMessage(body);
    if (!message) return;
    this.heardAt = this.deps.now();
    if (this.snapshot.message === PHONE_SILENT_MESSAGE) this.update({ message: null });
    switch (message.type) {
      case 'state': {
        if (message.lan && message.lan !== pairing.lan) {
          // The TV moved (new address or port). Remember it and try the LAN again.
          this.pairing = { ...pairing, lan: message.lan };
          this.deps.save(this.pairing);
          if (!this.lanUp) {
            this.lanRetry?.cancel();
            this.lanRetry = null;
            this.openLan();
          }
        }
        if (this.snapshot.state && message.seq < this.snapshot.state.seq && message.seq > 0 && this.snapshot.state.seq - message.seq < 1000) {
          // An older line that arrived late on the other transport.
          return;
        }
        this.update({ state: message });
        return;
      }
      case 'presets':
        this.update({ presets: message.items });
        return;
      case 'ack':
        this.update({ lastAck: { id: message.id, ok: message.ok } });
        return;
      case 'bye':
        this.closeSession();
        this.pairing = null;
        this.deps.clear();
        this.update({ ...EMPTY, message: PHONE_UNPAIRED_MESSAGE });
        return;
      case 'beat':
      case 'event':
      case 'command':
        return;
      default: {
        const unexpected: never = message;
        return unexpected;
      }
    }
  }

  /** After a sync, expect a state line. Silence means a stale pairing or a TV that is off. */
  private watchForSilence(): void {
    this.silence?.cancel();
    const askedAt = this.deps.now();
    this.silence = this.deps.schedule(SILENT_TV_MS, () => {
      this.silence = null;
      if (this.stopped || !this.pairing || this.heardAt >= askedAt) return;
      if (this.snapshot.status === 'connected') this.update({ message: PHONE_SILENT_MESSAGE });
    });
  }

  private refreshStatus(): void {
    if (!this.pairing) return;
    if (this.lanUp) this.update({ status: 'connected', via: 'lan', message: null });
    else if (this.relayJoined) this.update({ status: 'connected', via: 'relay', message: null });
    else this.update({ status: this.deps.config || this.pairing.lan ? 'connecting' : 'offline', via: null });
  }

  private update(patch: Partial<PhoneRemoteSnapshot>): void {
    this.snapshot = { ...this.snapshot, ...patch };
    this.emit();
  }

  private emit(): void {
    this.onChange({ ...this.snapshot });
  }
}
