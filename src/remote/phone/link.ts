/**
 * One phone-to-TV session: the local socket, the relay fallback, and the
 * clock offset measured from that TV's pongs.
 *
 * The phone hub owns a list of these. This file does not decide what the
 * workout should be doing. It only carries lines and reports what came back.
 */

import {
  encodeMessage,
  outdatedPeer,
  readMessage,
  updateAppMessage,
  type RemoteMessage,
  type RemotePresetItem,
  type RemoteState,
} from '../protocol';
import { openRelay, sealRelay } from '../relay/envelope';
import { hexEncode } from '../relay/crypto';
import { relayBackoffMs, sessionChannel } from '../relay/pairing';
import type { RealtimeListener, RelayConfig } from '../relay/realtime';
import type { RelayLink } from '../relay/session';
import { noteOffsetSample, type OffsetSample } from '../clock';
import { parseLanEndpoint } from '../lan/framing';

import { CLOCK_PING_MS, LAN_PING_MS, PHONE_NO_ROUTE_MESSAGE, PHONE_SILENT_MESSAGE, SILENT_TV_MS } from './constants';
import type { PhonePairing } from './storage';

export type TvLinkStatus = 'connecting' | 'connected' | 'offline';

export interface LanSocketListener {
  connected: () => void;
  message: (payload: unknown) => void;
  closed: () => void;
}

export interface LanSocket {
  send: (payload: unknown) => void;
  close: () => void;
}

export interface TvLinkDeps {
  now: () => number;
  randomBytes: (count: number) => Uint8Array;
  config: RelayConfig | null;
  open: (channel: string, listener: RealtimeListener) => RelayLink;
  connectLan: (host: string, port: number, listener: LanSocketListener) => LanSocket;
  schedule: (ms: number, fn: () => void) => { cancel: () => void };
}

export interface TvLinkHooks {
  onChange: () => void;
  /** Status just became connected. The hub sends sync and, if needed, the session. */
  onConnected: (link: TvLink) => void;
  /** The local socket just came up while the relay was already carrying the session. */
  onLan: (link: TvLink) => void;
  onState: (link: TvLink) => void;
  onAck: (link: TvLink) => void;
  onBye: (link: TvLink) => void;
  /** A new offset, or this TV just revealed it understands clock sync. */
  onClock: (link: TvLink) => void;
  onPersist: () => void;
}

const LAN_RETRY_MAX_MS = 30_000;

export class TvLink {
  status: TvLinkStatus = 'connecting';
  via: 'lan' | 'relay' | null = null;
  message: string | null = null;
  state: RemoteState | null = null;
  presets: RemotePresetItem[] = [];
  lastAck: { id: string; ok: boolean } | null = null;
  /** TV clock minus phone clock. Null until a usable pong. */
  offsetMs: number | null = null;
  /**
   * True when this TV sends `sync` or answers a ping. False after a state
   * line from an older build. Null until the first of those.
   */
  capable: boolean | null = null;
  /** Reconnect should be given the phone session. The hub sets this. */
  needsCatchUp = false;
  /** A clock command went out before we knew the offset. Snap once we do. */
  needsClock = false;
  /** Preset id we believe this TV is showing. */
  presetAt: string | null = null;
  /** Command id of a preset sent so the hub can adopt after the TV opens it. */
  presetWait: string | null = null;
  /** Last time we pushed a correction at a TV that had drifted. */
  correctedAt = 0;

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
  private clockPing: { cancel: () => void } | null = null;
  private silence: { cancel: () => void } | null = null;
  private heardAt = 0;
  private seen = new Map<string, number>();
  private seq = 0;
  private stopped = false;
  private samples: OffsetSample[] = [];
  private lastPing: { id: string; t0: number } | null = null;
  private wasConnected = false;

  constructor(
    private readonly deps: TvLinkDeps,
    public pairing: PhonePairing,
    private readonly hooks: TvLinkHooks,
  ) {}

  /** `adopted` is the socket the handshake already opened. */
  start(adopted: LanSocket | null): void {
    if (this.stopped) return;
    if (adopted) this.attach(adopted);
    else if (this.pairing.lan) this.openLan();
    if (this.deps.config) this.openRelay();
    else if (!this.pairing.lan && !adopted) {
      this.status = 'offline';
      this.message = PHONE_NO_ROUTE_MESSAGE;
      this.hooks.onChange();
    }
  }

  wake(): void {
    if (this.stopped) return;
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
  }

  /** A frame on the adopted handshake socket. */
  receive(payload: unknown): void {
    if (this.stopped) return;
    this.onEnvelope(payload);
  }

  /** The adopted handshake socket closed. */
  socketClosed(): void {
    if (this.stopped || this.lan == null) return;
    this.onLanClosed(true);
  }

  sendLine(line: string): boolean {
    if (this.stopped) return false;
    const body = line.endsWith('\n') ? line.slice(0, -1) : line;
    this.seq += 1;
    const sealed = sealRelay(this.pairing.secret, body, this.seq, this.deps.now());
    if (!sealed) return false;
    if (this.lanUp && this.lan) {
      this.lan.send({ ...sealed, pid: this.pairing.pairingId });
      return true;
    }
    if (this.relayJoined && this.relay) {
      this.relay.send(sealed);
      return true;
    }
    return false;
  }

  /** Forget us on the TV, then close. */
  unpair(): void {
    if (this.stopped) return;
    const told = this.sendLine(encodeMessage({ v: 1, type: 'bye' }));
    this.stop(told ? 300 : 0);
  }

  armSilence(): void {
    this.silence?.cancel();
    const askedAt = this.deps.now();
    this.silence = this.deps.schedule(SILENT_TV_MS, () => {
      this.silence = null;
      if (this.stopped || this.heardAt >= askedAt) return;
      if (this.status === 'connected') {
        this.message = PHONE_SILENT_MESSAGE;
        this.hooks.onChange();
      }
    });
  }

  stop(lingerMs = 0): void {
    if (this.stopped) return;
    this.stopped = true;
    this.silence?.cancel();
    this.silence = null;
    this.relayGen += 1;
    this.lanGen += 1;
    this.relayRetry?.cancel();
    this.relayRetry = null;
    this.lanRetry?.cancel();
    this.lanRetry = null;
    this.ping?.cancel();
    this.ping = null;
    this.clockPing?.cancel();
    this.clockPing = null;
    const relay = this.relay;
    const lan = this.lan;
    this.relay = null;
    this.relayJoined = false;
    this.lanUp = false;
    this.lan = null;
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

  private attach(socket: LanSocket): void {
    const already = this.wasConnected;
    this.lan = socket;
    this.lanUp = true;
    this.armKeepalive();
    this.publish();
    if (already) this.hooks.onLan(this);
  }

  private openRelay(): void {
    if (!this.deps.config || this.stopped) return;
    const gen = ++this.relayGen;
    this.relayJoined = false;
    this.relay = this.deps.open(sessionChannel(this.pairing.pairingId), {
      joined: () => {
        if (gen !== this.relayGen || this.stopped) return;
        this.relayJoined = true;
        this.relayAttempt = 0;
        this.publish();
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
          if (gen === this.relayGen && !this.stopped) this.openRelay();
        });
        this.publish();
      },
    });
  }

  private openLan(): void {
    const target = parseLanEndpoint(this.pairing.lan);
    if (!target || this.stopped) return;
    const gen = ++this.lanGen;
    let opened = false;
    const socket = this.deps.connectLan(target.host, target.port, {
      connected: () => {
        if (gen !== this.lanGen || this.stopped) return;
        opened = true;
        this.lanAttempt = 0;
        this.attach(socket);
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

  private onLanClosed(wasOpen: boolean): void {
    if (this.stopped) return;
    this.lanUp = false;
    this.lan = null;
    this.ping?.cancel();
    this.ping = null;
    this.lanAttempt += 1;
    const wait = wasOpen ? 1000 : Math.min(LAN_RETRY_MAX_MS, 2500 * 2 ** Math.min(this.lanAttempt - 1, 4));
    const gen = ++this.lanGen;
    this.lanRetry?.cancel();
    this.lanRetry = this.deps.schedule(wait, () => {
      this.lanRetry = null;
      if (gen === this.lanGen && !this.stopped) this.openLan();
    });
    this.publish();
  }

  private armKeepalive(): void {
    const gen = this.lanGen;
    this.ping?.cancel();
    const tick = () => {
      this.ping = this.deps.schedule(LAN_PING_MS, () => {
        if (gen !== this.lanGen || !this.lanUp) return;
        this.lan?.send({ kind: 'ping' });
        tick();
      });
    };
    tick();
  }

  private armClockPings(): void {
    if (this.clockPing) return;
    const send = () => {
      if (this.stopped || this.status !== 'connected') return;
      const id = hexEncode(this.deps.randomBytes(6));
      const t0 = this.deps.now();
      this.lastPing = { id, t0 };
      this.sendLine(encodeMessage({ v: 1, type: 'ping', id, t: t0 }));
    };
    send();
    const tick = () => {
      this.clockPing = this.deps.schedule(CLOCK_PING_MS, () => {
        this.clockPing = null;
        if (this.stopped || this.status !== 'connected') return;
        send();
        tick();
      });
    };
    tick();
  }

  private publish(): void {
    const connected = this.lanUp || this.relayJoined;
    const next: TvLinkStatus = connected ? 'connected' : this.deps.config || this.pairing.lan ? 'connecting' : 'offline';
    const via = this.lanUp ? 'lan' : this.relayJoined ? 'relay' : null;
    const became = next === 'connected' && !this.wasConnected;
    this.status = next;
    this.via = via;
    if (connected) this.message = null;
    if (!connected) {
      this.clockPing?.cancel();
      this.clockPing = null;
    }
    this.wasConnected = connected;
    this.hooks.onChange();
    if (became) {
      this.armClockPings();
      this.hooks.onConnected(this);
    }
  }

  private onEnvelope(payload: unknown): void {
    const body = openRelay(this.pairing.secret, payload, this.deps.now(), this.seen);
    if (!body) return;
    const read = readMessage(body);
    if (!read.ok) {
      if (read.reason === 'version') {
        this.message = updateAppMessage(outdatedPeer(read.version, 'phone', 'tv'));
        this.hooks.onChange();
      }
      return;
    }
    const message = read.message;
    this.heardAt = this.deps.now();
    if (this.message === PHONE_SILENT_MESSAGE) this.message = null;
    switch (message.type) {
      case 'state':
        this.takeState(message);
        return;
      case 'presets':
        this.presets = message.items;
        this.hooks.onChange();
        return;
      case 'ack':
        this.lastAck = { id: message.id, ok: message.ok };
        this.hooks.onAck(this);
        return;
      case 'bye':
        this.hooks.onBye(this);
        this.stop();
        return;
      case 'pong':
        this.takePong(message);
        return;
      case 'ping':
      case 'beat':
      case 'event':
      case 'command':
        return;
      case 'notice':
        this.message = updateAppMessage(message.device);
        this.hooks.onChange();
        return;
      default: {
        const unexpected: never = message;
        return unexpected;
      }
    }
  }

  private takeState(message: RemoteState): void {
    if (message.lan && message.lan !== this.pairing.lan) {
      this.pairing = { ...this.pairing, lan: message.lan };
      this.hooks.onPersist();
      if (!this.lanUp) {
        this.lanRetry?.cancel();
        this.lanRetry = null;
        this.openLan();
      }
    }
    if (message.tvName && message.tvName !== this.pairing.name) {
      this.pairing = { ...this.pairing, name: message.tvName };
      this.hooks.onPersist();
    }
    const wasCapable = this.capable;
    if (message.sync === true) this.capable = true;
    else if (this.capable == null) this.capable = false;
    if (
      this.state &&
      message.seq < this.state.seq &&
      message.seq > 0 &&
      this.state.seq - message.seq < 1000
    ) {
      return;
    }
    this.state = message;
    this.hooks.onState(this);
    if (this.capable !== wasCapable) this.hooks.onClock(this);
  }

  private takePong(message: Extract<RemoteMessage, { type: 'pong' }>): void {
    const sent = this.lastPing;
    if (!sent || message.id !== sent.id || message.echo !== sent.t0) return;
    const noted = noteOffsetSample(this.samples, {
      t0: sent.t0,
      t1: message.recv,
      t2: message.t,
      t3: this.deps.now(),
    });
    this.samples = noted.samples;
    const was = this.offsetMs;
    if (noted.offsetMs != null) this.offsetMs = noted.offsetMs;
    const gained = this.capable !== true;
    this.capable = true;
    if (gained || (noted.offsetMs != null && noted.offsetMs !== was)) this.hooks.onClock(this);
  }
}
