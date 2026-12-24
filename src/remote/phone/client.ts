/**
 * Phone side of remote control. One phone pairs with up to 6 TVs and runs
 * them together.
 *
 * Source of truth: the phone session in src/remote/clock.ts. Start, pause,
 * seek, presets, and the other coach commands update that session first, then
 * fan out to every TV that is connected right now. An offline TV is skipped
 * in the same turn — it does not delay the others — and when it reconnects
 * it receives the session (elapsed time and running or paused) and jumps to
 * it. Each command carries an absolute timestamp on the TV's own clock, after
 * the offset measured from round-trip pings, so the screens share one instant
 * instead of starting whenever the packet arrived.
 *
 * The digits on the Remote tab are copied from the lead TV: the earliest
 * paired TV that is currently connected. That TV is held to the session, so
 * its snapshot is the session the coach is looking at. State from the other
 * TVs is not copied onto the session and is not forwarded. The only state
 * that changes the session, besides the coach's own commands, is a real
 * change on a TV this phone did not just command — the Apple Watch, or the
 * buttons on that TV. That one adoption is sent to the other TVs once.
 * Echoes of the phone's own command ids are display-only, which is what
 * stops the TVs from driving each other in a loop.
 *
 * The watch still speaks to the Apple TV it is paired with. The four watch
 * commands are unchanged. This phone sees the result on that TV and catches
 * the other TVs up, so the watch runs every TV this phone runs.
 *
 * An older TV that never answers a ping still receives the plain commands
 * (start, pause, resume, reset, and the rest) with no timestamp. That is the
 * single-TV behavior it already had. It does not receive `adopt`.
 */

import {
  encodeMessage,
  outdatedPeer,
  REMOTE_MAX_REPS,
  updateAppMessage,
  type RemoteCommandName,
  type RemotePresetItem,
  type RemoteState,
} from '../protocol';
import { encodeBase64, splitBase64 } from '../../branding/cloud/protocol';
import { hexEncode } from '../relay/crypto';
import {
  comparisonCode,
  confirmTag,
  confirmTagMatches,
  confirmTvShows,
  derivePairKeys,
  exchangeKeyPair,
  pairTranscript,
  publicKeyFromHex,
  type ExchangeKeyPair,
  type PairTranscriptFields,
} from '../relay/exchange';
import {
  acceptMessage,
  controllerOfferDecision,
  handshakeChannel,
  helloMessage,
  readHandshake,
  PAIRING_CODE_MESSAGE,
  PAIRING_CONFIRM_MS,
  PAIRING_DENIED_MESSAGE,
  PAIRING_NETWORK_MESSAGE,
} from '../relay/pairing';
import type { RelayConfig } from '../relay/realtime';
import type { RelayLink } from '../relay/session';
import type { RemotePairTarget } from '../pairLink';
import {
  applyClockCommand,
  emptySession,
  foreignClockChange,
  sessionElapsed,
  sessionFromLead,
  toTvClock,
  type ClockSession,
} from '../clock';

import {
  ADOPT_AFTER_PRESET_MS,
  CATCHUP_HOLD_MS,
  LAN_CONNECT_MS,
  OFFER_WAIT_MS,
  PHONE_NO_ROUTE_MESSAGE,
  PHONE_SCAN_INSTEAD_MESSAGE,
  PHONE_TV_LIMIT_MESSAGE,
  PHONE_UNPAIRED_MESSAGE,
} from './constants';
import { TvLink, type LanSocket, type TvLinkDeps } from './link';
import { MAX_PHONE_TVS, type PhonePairing } from './storage';
import { tvDisplayName } from './view';

export type { LanSocket, LanSocketListener } from './link';
export {
  ADOPT_AFTER_PRESET_MS,
  CATCHUP_HOLD_MS,
  LAN_CONNECT_MS,
  LAN_PING_MS,
  OFFER_WAIT_MS,
  PHONE_NO_ROUTE_MESSAGE,
  PHONE_SCAN_INSTEAD_MESSAGE,
  PHONE_SILENT_MESSAGE,
  PHONE_TV_LIMIT_MESSAGE,
  PHONE_UNPAIRED_MESSAGE,
  SILENT_TV_MS,
} from './constants';

export type PhoneStatus = 'unpaired' | 'pairing' | 'connecting' | 'connected' | 'offline';

export interface PhoneTvStatus {
  pairingId: string;
  name: string;
  status: 'connected' | 'connecting' | 'offline';
  via: 'lan' | 'relay' | null;
}

export interface PhoneRemoteSnapshot {
  status: PhoneStatus;
  via: 'lan' | 'relay' | null;
  /** Shown under the controls. Null when there is nothing to say. */
  message: string | null;
  /** True while a new TV is being paired. The TVs already paired stay up. */
  pairing: boolean;
  state: RemoteState | null;
  presets: RemotePresetItem[];
  /** Last answer from the lead TV, so a refused command can say "Not now". */
  lastAck: { id: string; ok: boolean } | null;
  tvs: PhoneTvStatus[];
}

export interface PhoneRemoteDeps extends TvLinkDeps {
  config: RelayConfig | null;
  deviceName: string;
  save: (tvs: PhonePairing[]) => void;
  clear: () => void;
}

const EMPTY: PhoneRemoteSnapshot = {
  status: 'unpaired',
  via: null,
  message: null,
  pairing: false,
  state: null,
  presets: [],
  lastAck: null,
  tvs: [],
};

const CLOCK_AT = new Set<RemoteCommandName>([
  'start',
  'pause',
  'resume',
  'reset',
  'seekBack',
  'seekForward',
  'previousRound',
  'nextRound',
]);

interface Handshake {
  target: RemotePairTarget;
  nonce: string;
  keys: ExchangeKeyPair;
  via: 'lan' | 'relay';
  lan: LanSocket | null;
  link: RelayLink | null;
  timers: { cancel: () => void }[];
  done: boolean;
  owner: TvLink | null;
  /** Set once the offer tag checks out. Saved only after the TV sends ready. */
  agreed: { pairingId: string; secret: string } | null;
}

export class PhoneRemote {
  snapshot: PhoneRemoteSnapshot = { ...EMPTY, tvs: [] };

  private readonly links = new Map<string, TvLink>();
  private handshake: Handshake | null = null;
  private pairing = false;
  private banner: string | null = null;
  private session: ClockSession = emptySession(0);
  /** A lead snapshot has been copied in, or the coach has sent a command. */
  private seeded = false;
  /** The coach or the watch has changed the clock, so a late TV should catch up. */
  private commanded = false;
  private sentIds: string[] = [];
  private expectEcho: string | null = null;
  private holdUntil = 0;
  private stopped = false;
  private lastBeatSent = 0;

  constructor(
    private readonly deps: PhoneRemoteDeps,
    private readonly onChange: (snapshot: PhoneRemoteSnapshot) => void,
  ) {
    this.session = emptySession(deps.now());
  }

  /** Resume saved TVs after the app starts. A single record is the old install. */
  start(stored: PhonePairing[] | PhonePairing | null): void {
    if (this.stopped) return;
    const list = !stored ? [] : Array.isArray(stored) ? stored : [stored];
    for (const record of list) this.openLink(record, null);
    this.emit();
  }

  /** Pair another TV. The TVs already paired stay paired. */
  pair(target: RemotePairTarget): void {
    if (this.stopped) return;
    if (this.links.size >= MAX_PHONE_TVS) {
      this.banner = PHONE_TV_LIMIT_MESSAGE;
      this.emit();
      return;
    }
    this.cancelHandshake();
    this.banner = null;
    this.pairing = true;
    this.emit();
    const nonce = hexEncode(this.deps.randomBytes(16));
    const keys = exchangeKeyPair(this.deps.randomBytes);
    if (!keys) {
      this.pairing = false;
      this.banner = PAIRING_NETWORK_MESSAGE;
      this.emit();
      return;
    }
    if (target.lan && target.token) {
      this.lanHandshake(target, nonce, keys);
      return;
    }
    this.relayHandshake(target, nonce, keys);
  }

  /**
   * Send one command to every connected TV. Returns false only when none of
   * them can take it. An offline TV is skipped and catches up later.
   */
  command(name: RemoteCommandName, presetId?: string): boolean {
    if (this.stopped || this.links.size === 0) return false;
    const now = this.deps.now();
    if (name !== 'sync') {
      this.seeded = true;
      this.commanded = true;
      this.session = applyClockCommand(this.session, name, now, presetId);
    }
    const id = this.mint();
    if (name !== 'sync') this.armHold(id);
    let any = false;
    for (const link of this.links.values()) {
      if (name === 'sync') link.armSilence();
      const sent = link.sendLine(this.commandLine(link, name, id, presetId, now));
      if (!sent) {
        if (name !== 'sync') link.needsCatchUp = true;
        continue;
      }
      any = true;
      if (name === 'preset' && presetId) link.presetAt = presetId;
      if (CLOCK_AT.has(name) && link.offsetMs == null) link.needsClock = true;
    }
    return any;
  }

  /** Push this phone's gym name, and optionally a prepared logo, to every connected TV. */
  sendBrand(input: { gymName: string; logo?: Uint8Array | null; mime?: 'jpeg' | 'png' }): boolean {
    if (this.stopped || this.links.size === 0) return false;
    const gymName = input.gymName.trim().slice(0, 48);
    if (!gymName) return false;
    let any = false;
    const nameLine = encodeMessage({ v: 1, type: 'command', id: this.mint(), name: 'setBrand', gymName });
    for (const link of this.links.values()) {
      if (link.sendLine(nameLine)) any = true;
    }
    const logo = input.logo;
    const mime = input.mime;
    if (!logo || !mime || logo.byteLength < 24) return any;
    const transfer = hexEncode(this.deps.randomBytes(8)).slice(0, 16);
    const data = encodeBase64(logo);
    const chunks = splitBase64(data);
    const begin = encodeMessage({
      v: 1,
      type: 'command',
      id: this.mint(),
      name: 'logoBegin',
      transfer,
      chunks: chunks.length,
      bytes: logo.byteLength,
      mime,
    });
    for (const link of this.links.values()) {
      if (link.sendLine(begin)) any = true;
    }
    chunks.forEach((chunk, index) => {
      const line = encodeMessage({ v: 1, type: 'command', id: this.mint(), name: 'logoChunk', transfer, index, data: chunk });
      for (const link of this.links.values()) link.sendLine(line);
    });
    const end = encodeMessage({ v: 1, type: 'command', id: this.mint(), name: 'logoEnd', transfer });
    for (const link of this.links.values()) link.sendLine(end);
    return any;
  }

  /** Reps past the last full round, for each connected TV's finish summary. 0 clears them. */
  setReps(reps: number): boolean {
    if (this.stopped || this.links.size === 0 || !Number.isInteger(reps) || reps < 0 || reps > REMOTE_MAX_REPS) return false;
    const id = this.mint();
    const line = encodeMessage({ v: 1, type: 'command', id, name: 'setReps', reps });
    let any = false;
    for (const link of this.links.values()) {
      if (link.sendLine(line)) any = true;
    }
    return any;
  }

  /**
   * Tell every connected TV a beat happened. Timing only: a timestamp and a tempo.
   * Beats closer than 250ms are dropped so a noisy detector cannot flood the link.
   */
  sendBeat(at: number, bpm: number): boolean {
    if (this.links.size === 0 || !Number.isInteger(at) || at <= 0 || at > 10_000_000_000_000) return false;
    if (!Number.isInteger(bpm) || bpm < 0 || bpm > 220) return false;
    const now = this.deps.now();
    if (now - this.lastBeatSent < 250) return false;
    let any = false;
    for (const link of this.links.values()) {
      // Each TV has its own clock. A raw phone timestamp in the future never paints.
      const t = link.offsetMs != null ? toTvClock(at, link.offsetMs) : at;
      const line = encodeMessage({ v: 1, type: 'beat', t, bpm });
      if (link.sendLine(line)) any = true;
    }
    if (any) this.lastBeatSent = now;
    return any;
  }

  /**
   * Forget one TV, or every TV when no id is given. That TV is told to forget
   * this phone. The others stay paired.
   */
  unpair(pairingId?: string): void {
    if (this.stopped) return;
    const targets = [...this.links.values()].filter((link) => !pairingId || link.pairing.pairingId === pairingId);
    for (const link of targets) {
      this.links.delete(link.pairing.pairingId);
      link.unpair();
    }
    if (this.links.size === 0) this.forgetSession();
    this.persist();
    this.emit();
  }

  /** Cancel a pairing attempt that has not finished. Paired TVs stay paired. */
  cancelPairing(): void {
    if (!this.handshake && !this.pairing) return;
    this.cancelHandshake();
    this.pairing = false;
    this.emit();
  }

  /** The app came back to the foreground: reconnect now instead of waiting for a backoff. */
  wake(): void {
    if (this.stopped) return;
    for (const link of this.links.values()) link.wake();
  }

  stop(): void {
    this.stopped = true;
    this.cancelHandshake();
    for (const link of this.links.values()) link.stop();
    this.links.clear();
  }

  // Pairing

  private helloFor(hs: Handshake) {
    return helloMessage(hs.nonce, {
      role: 'phone',
      eph: hexEncode(hs.keys.publicKey),
      name: this.deps.deviceName,
      token: hs.target.token ?? undefined,
    });
  }

  private lanHandshake(target: RemotePairTarget, nonce: string, keys: ExchangeKeyPair): void {
    const lan = target.lan;
    if (!lan) return;
    const hs: Handshake = { target, nonce, keys, via: 'lan', lan: null, link: null, timers: [], done: false, owner: null, agreed: null };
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
      this.relayHandshake(target, nonce, keys);
    };
    hs.timers.push(this.deps.schedule(LAN_CONNECT_MS, fallback));
    const socket = this.deps.connectLan(lan.host, lan.port, {
      connected: () => {
        if (this.handshake !== hs || hs.done) return;
        socket.send(this.helloFor(hs));
      },
      message: (payload) => {
        if (hs.done) {
          hs.owner?.receive(payload);
          return;
        }
        if (this.handshake !== hs) return;
        this.onOffer(hs, payload, (message) => socket.send(message));
      },
      closed: () => {
        if (hs.done) {
          hs.owner?.socketClosed();
          return;
        }
        if (this.handshake !== hs) return;
        fallback();
      },
    });
    hs.lan = socket;
  }

  private relayHandshake(target: RemotePairTarget, nonce: string, keys?: ExchangeKeyPair): void {
    if (!this.deps.config) {
      this.handshake = null;
      this.pairing = false;
      this.banner = target.lan ? PHONE_NO_ROUTE_MESSAGE : PHONE_SCAN_INSTEAD_MESSAGE;
      this.emit();
      return;
    }
    const hs: Handshake = this.handshake ?? {
      target,
      nonce,
      keys: keys ?? exchangeKeyPair(this.deps.randomBytes) ?? { privateKey: new Uint8Array(32), publicKey: new Uint8Array(32) },
      via: 'relay',
      lan: null,
      link: null,
      timers: [],
      done: false,
      owner: null,
      agreed: null,
    };
    if (keys) hs.keys = keys;
    hs.via = 'relay';
    this.handshake = hs;
    const hello = () => hs.link?.send(this.helloFor(hs));
    hs.link = this.deps.open(handshakeChannel(target.code), {
      joined: () => {
        if (this.handshake !== hs || hs.done) return;
        hello();
        hs.timers.push(this.deps.schedule(2000, () => this.handshake === hs && !hs.done && hello()));
        hs.timers.push(this.deps.schedule(5000, () => this.handshake === hs && !hs.done && hello()));
        hs.timers.push(
          this.deps.schedule(OFFER_WAIT_MS, () => {
            if (this.handshake !== hs || hs.done) return;
            this.cancelHandshake();
            this.pairing = false;
            this.banner = PAIRING_CODE_MESSAGE;
            this.emit();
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
        this.pairing = false;
        this.banner = PAIRING_NETWORK_MESSAGE;
        this.emit();
      },
    });
  }

  private onOffer(hs: Handshake, payload: unknown, reply: (message: unknown) => void): void {
    const read = readHandshake(payload);
    if (!read.ok) {
      if (read.reason !== 'version') return;
      this.failHandshake(updateAppMessage(outdatedPeer(read.version, 'phone', 'tv')));
      return;
    }
    const message = read.message;
    if (message.kind === 'reject') {
      this.failHandshake(message.reason === 'denied' ? PAIRING_DENIED_MESSAGE : updateAppMessage(message.device));
      return;
    }
    if (message.kind === 'ready') {
      if (!hs.agreed || message.pairingId !== hs.agreed.pairingId) return;
      this.finishPair(hs, hs.agreed.secret, message.pairingId);
      return;
    }
    if (message.kind !== 'offer') return;
    const decision = controllerOfferDecision(message);
    if (decision !== 'exchange' || !message.eph || !message.conf) {
      // A QR token must not accept a raw secret, and neither does a typed code.
      this.failHandshake(updateAppMessage('tv'));
      return;
    }
    const tvPublic = publicKeyFromHex(message.eph);
    if (!tvPublic) return;
    const fields: PairTranscriptFields = {
      code: hs.target.code,
      role: 'phone',
      nonce: hs.nonce,
      controllerPublic: hs.keys.publicKey,
      tvPublic,
      pairingId: message.pairingId,
      token: hs.target.token,
    };
    const derived = derivePairKeys(hs.keys.privateKey, tvPublic, fields);
    const sas = comparisonCode(hs.keys.privateKey, tvPublic, {
      role: 'phone',
      nonce: hs.nonce,
      controllerPublic: hs.keys.publicKey,
      tvPublic,
      pairingId: message.pairingId,
    });
    if (!derived || !sas || !confirmTagMatches(derived.macKey, 'offer', pairTranscript(fields), message.conf)) return;
    if (this.links.has(message.pairingId) || this.links.size >= MAX_PHONE_TVS) {
      hs.done = true;
      this.cancelHandshake();
      this.pairing = false;
      this.banner = this.links.size >= MAX_PHONE_TVS ? PHONE_TV_LIMIT_MESSAGE : null;
      this.emit();
      return;
    }
    hs.agreed = { pairingId: message.pairingId, secret: hexEncode(derived.sessionSecret) };
    this.banner = confirmTvShows(sas);
    this.emit();
    for (const timer of hs.timers) timer.cancel();
    hs.timers = [
      this.deps.schedule(PAIRING_CONFIRM_MS, () => {
        if (this.handshake !== hs || hs.done) return;
        this.failHandshake(PAIRING_DENIED_MESSAGE);
      }),
    ];
    reply(acceptMessage(message.pairingId, hs.nonce, confirmTag(derived.macKey, 'accept', pairTranscript(fields))));
  }

  private finishPair(hs: Handshake, secret: string, pairingId: string): void {
    if (this.links.has(pairingId) || this.links.size >= MAX_PHONE_TVS) {
      hs.done = true;
      this.cancelHandshake();
      this.pairing = false;
      this.banner = this.links.size >= MAX_PHONE_TVS ? PHONE_TV_LIMIT_MESSAGE : null;
      this.emit();
      return;
    }
    hs.done = true;
    for (const timer of hs.timers) timer.cancel();
    hs.timers = [];
    const lan = hs.target.lan ? `${hs.target.lan.host}:${hs.target.lan.port}` : undefined;
    const record: PhonePairing = { pairingId, secret, pairedAt: this.deps.now(), ...(lan ? { lan } : {}) };
    const adopted = hs.via === 'lan' ? hs.lan : null;
    if (!adopted && hs.link) {
      const relay = hs.link;
      this.deps.schedule(250, () => relay.close());
    }
    this.handshake = null;
    this.pairing = false;
    this.banner = null;
    const link = this.createLink(record);
    hs.owner = link;
    link.start(adopted);
    this.persist();
    this.emit();
  }

  private failHandshake(banner: string): void {
    this.cancelHandshake();
    this.pairing = false;
    this.banner = banner;
    this.emit();
  }

  private cancelHandshake(): void {
    const hs = this.handshake;
    if (!hs) return;
    this.handshake = null;
    hs.done = true;
    for (const timer of hs.timers) timer.cancel();
    hs.timers = [];
    if (!hs.owner) {
      try {
        hs.lan?.close();
      } catch {
        // Already gone.
      }
    }
    if (!hs.owner) hs.link?.close();
  }

  private openLink(record: PhonePairing, adopted: LanSocket | null): TvLink {
    const link = this.createLink(record);
    link.start(adopted);
    return link;
  }

  private createLink(record: PhonePairing): TvLink {
    const link = new TvLink(this.linkDeps(), record, {
      onChange: () => this.emit(),
      onConnected: (current) => this.onConnected(current),
      onLan: (current) => this.wantSync(current),
      onState: (current) => this.onState(current),
      onAck: (current) => this.onAck(current),
      onBye: (current) => this.onBye(current),
      onClock: (current) => this.onClock(current),
      onPersist: () => this.persist(),
    });
    this.links.set(record.pairingId, link);
    return link;
  }

  private linkDeps(): TvLinkDeps {
    return {
      now: this.deps.now,
      randomBytes: this.deps.randomBytes,
      config: this.deps.config,
      open: this.deps.open,
      connectLan: this.deps.connectLan,
      schedule: this.deps.schedule,
    };
  }

  // Session

  private onConnected(link: TvLink): void {
    if (this.sessionNeedsCatchUp()) link.needsCatchUp = true;
    this.pushCatchUp(link);
    this.wantSync(link);
  }

  private onClock(link: TvLink): void {
    if (!this.commanded && link === this.lead() && link.state) {
      this.session = sessionFromLead(link.state, link.offsetMs ?? 0, this.deps.now(), this.session.presetId);
      this.seeded = true;
    }
    if (link.needsCatchUp || link.needsClock) {
      link.needsClock = false;
      if (this.sessionNeedsCatchUp()) {
        link.needsCatchUp = true;
        this.pushCatchUp(link);
      }
    }
    this.emit();
  }

  private onState(link: TvLink): void {
    const state = link.state;
    if (!state) return;
    if (link.needsCatchUp) {
      this.pushCatchUp(link);
      this.emit();
      return;
    }
    const now = this.deps.now();
    if (this.holdUntil > now && state.echo !== this.expectEcho) {
      this.emit();
      return;
    }
    if (!this.seeded) {
      if (link !== this.lead()) {
        this.emit();
        return;
      }
      this.seeded = true;
      this.follow(link, state);
      if (this.session.running || this.session.paused) {
        this.commanded = true;
        this.catchUpExcept(link);
      }
      this.emit();
      return;
    }
    if (state.echo && this.known(state.echo)) {
      if (link === this.lead()) this.follow(link, state);
      if (state.echo === this.expectEcho) this.holdUntil = 0;
      this.emit();
      return;
    }
    const offset = link.offsetMs ?? 0;
    if (!foreignClockChange(this.session, state, offset, now)) {
      if (link === this.lead()) this.follow(link, state);
      this.emit();
      return;
    }
    const flagsDiffer = state.running !== this.session.running || state.paused !== this.session.paused;
    if (!flagsDiffer && link !== this.lead()) {
      if (now - link.correctedAt > CATCHUP_HOLD_MS) {
        link.correctedAt = now;
        link.needsCatchUp = true;
        this.pushCatchUp(link);
      }
      this.emit();
      return;
    }
    // Watch, or the buttons on a TV. Adopt once, then tell the other TVs.
    this.follow(link, state);
    this.commanded = true;
    this.holdUntil = now + CATCHUP_HOLD_MS;
    this.catchUpExcept(link);
    this.emit();
  }

  private onAck(link: TvLink): void {
    const ack = link.lastAck;
    if (!ack || !link.presetWait || ack.id !== link.presetWait) {
      this.emit();
      return;
    }
    link.presetWait = null;
    if (!ack.ok) {
      link.presetAt = null;
      this.emit();
      return;
    }
    link.presetAt = this.session.presetId;
    this.deps.schedule(ADOPT_AFTER_PRESET_MS, () => {
      if (this.stopped || !this.links.has(link.pairing.pairingId)) return;
      this.sendAdopt(link);
      this.emit();
    });
    this.emit();
  }

  private onBye(link: TvLink): void {
    this.links.delete(link.pairing.pairingId);
    if (this.links.size === 0) {
      this.forgetSession();
      this.banner = PHONE_UNPAIRED_MESSAGE;
    }
    this.persist();
    this.emit();
  }

  private follow(link: TvLink, state: RemoteState): void {
    if (state.elapsedMs == null) {
      const now = this.deps.now();
      const elapsed = state.running || state.paused ? sessionElapsed(this.session, now) : 0;
      this.session = { ...this.session, running: state.running, paused: state.paused, anchorAt: now, elapsedMs: elapsed };
      return;
    }
    this.session = sessionFromLead(state, link.offsetMs ?? 0, this.deps.now(), this.session.presetId);
  }

  private sessionNeedsCatchUp(): boolean {
    if (!this.commanded) return false;
    return this.session.running || this.session.paused || this.session.elapsedMs > 0 || this.session.presetId != null;
  }

  private catchUpExcept(source: TvLink): void {
    for (const link of this.links.values()) {
      if (link === source) continue;
      link.needsCatchUp = true;
      if (link.status === 'connected') this.pushCatchUp(link);
    }
  }

  private pushCatchUp(link: TvLink): void {
    if (!this.sessionNeedsCatchUp()) {
      link.needsCatchUp = false;
      return;
    }
    if (link.status !== 'connected') return;
    if (link.capable === false) {
      // An older TV keeps the plain commands it already understands. It has
      // no adopt, and forcing start on reconnect would zero a clock it still holds.
      link.needsCatchUp = false;
      return;
    }
    if (link.capable !== true || link.offsetMs == null) {
      link.needsCatchUp = true;
      return;
    }
    if (link.presetWait) return;
    if (this.session.presetId && link.presetAt !== this.session.presetId) {
      const id = this.mint();
      link.presetWait = id;
      link.sendLine(encodeMessage({ v: 1, type: 'command', id, name: 'preset', presetId: this.session.presetId }));
      return;
    }
    this.sendAdopt(link);
  }

  private sendAdopt(link: TvLink): void {
    if (link.offsetMs == null || link.status !== 'connected') return;
    const id = this.mint();
    this.armHold(id);
    const elapsed = Math.min(24 * 60 * 60 * 1000, Math.max(0, Math.round(this.session.elapsedMs)));
    link.sendLine(
      encodeMessage({
        v: 1,
        type: 'command',
        id,
        name: 'adopt',
        at: toTvClock(this.session.anchorAt, link.offsetMs),
        elapsedMs: elapsed,
        running: this.session.running,
        paused: this.session.paused,
      }),
    );
    link.needsCatchUp = false;
    link.needsClock = false;
  }

  private wantSync(link: TvLink): void {
    const id = this.mint();
    link.armSilence();
    link.sendLine(encodeMessage({ v: 1, type: 'command', id, name: 'sync' }));
  }

  private commandLine(link: TvLink, name: RemoteCommandName, id: string, presetId: string | undefined, now: number): string {
    const at = CLOCK_AT.has(name) && link.offsetMs != null ? toTvClock(now, link.offsetMs) : undefined;
    if (name === 'preset' && presetId) {
      return encodeMessage({ v: 1, type: 'command', id, name: 'preset', presetId });
    }
    return encodeMessage({ v: 1, type: 'command', id, name, ...(at != null ? { at } : {}) });
  }

  private forgetSession(): void {
    this.session = emptySession(this.deps.now());
    this.seeded = false;
    this.commanded = false;
    this.sentIds = [];
    this.expectEcho = null;
    this.holdUntil = 0;
  }

  private armHold(id: string): void {
    this.remember(id);
    this.expectEcho = id;
    this.holdUntil = this.deps.now() + CATCHUP_HOLD_MS;
  }

  private mint(): string {
    return hexEncode(this.deps.randomBytes(6));
  }

  private remember(id: string): void {
    this.sentIds.push(id);
    if (this.sentIds.length > 80) this.sentIds.splice(0, this.sentIds.length - 80);
  }

  private known(id: string): boolean {
    return this.sentIds.includes(id);
  }

  /** The earliest paired TV that is connected. Its snapshot is what the tab shows. */
  private lead(): TvLink | null {
    const connected = [...this.links.values()]
      .filter((link) => link.status === 'connected')
      .sort((a, b) => a.pairing.pairedAt - b.pairing.pairedAt || a.pairing.pairingId.localeCompare(b.pairing.pairingId));
    return connected[0] ?? null;
  }

  private shown(): TvLink | null {
    return (
      this.lead() ??
      [...this.links.values()].sort((a, b) => a.pairing.pairedAt - b.pairing.pairedAt)[0] ??
      null
    );
  }

  private persist(): void {
    const list = this.records();
    if (list.length === 0) this.deps.clear();
    else this.deps.save(list.map((item) => ({ ...item })));
  }

  private records(): PhonePairing[] {
    return [...this.links.values()]
      .map((link) => link.pairing)
      .sort((a, b) => a.pairedAt - b.pairedAt || a.pairingId.localeCompare(b.pairingId));
  }

  private emit(): void {
    const shown = this.shown();
    const lead = this.lead();
    const records = this.records();
    let status: PhoneStatus;
    if (this.links.size === 0 && this.pairing) status = 'pairing';
    else if (this.links.size === 0) status = 'unpaired';
    else if (lead) status = 'connected';
    else if ([...this.links.values()].some((link) => link.status === 'connecting')) status = 'connecting';
    else status = 'offline';
    const tvs = records.map((record) => {
      const link = this.links.get(record.pairingId);
      return {
        pairingId: record.pairingId,
        name: tvDisplayName(records, record.pairingId),
        status: link?.status ?? 'offline',
        via: link?.status === 'connected' ? (link.via) : null,
      };
    });
    this.snapshot = {
      status,
      via: lead?.via ?? null,
      message: this.banner ?? shown?.message ?? null,
      pairing: this.pairing,
      state: shown?.state ?? null,
      presets: shown?.presets ?? [],
      lastAck: shown?.lastAck ?? null,
      tvs,
    };
    this.onChange({ ...this.snapshot, tvs: tvs.map((tv) => ({ ...tv })) });
  }
}
