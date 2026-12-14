/**
 * TV side of remote control. One hub serves every paired controller: Apple
 * Watches and phones, over the Supabase Realtime relay and over the local
 * network. The 6-digit channel is only the handshake. Each saved pairing is a
 * long random channel plus one secret, and every message after the handshake
 * is HMAC-signed with that secret.
 *
 * Transports per pairing:
 *  - relay: one Realtime channel, kept open so a phone that leaves the Wi-Fi
 *    (or an Apple TV HD watch) still reaches the TV;
 *  - lan: zero or more TCP connections from a phone on the same network. While
 *    one is up, the TV sends that pairing's lines there instead of the relay.
 */

import { decodeMessage, encodeMessage, outdatedPeer, updateAppMessage, type RemotePeer } from '../protocol';

import { openRelay, relayVersionFault, sealRelay, type RelayEnvelope } from './envelope';
import {
  comparisonCode,
  confirmTag,
  confirmTagMatches,
  derivePairKeys,
  exchangeKeyPair,
  pairTranscript,
  publicKeyFromHex,
  type PairTranscriptFields,
} from './exchange';
import { hexEncode } from './crypto';
import {
  PAIRING_ATTEMPT_LIMIT,
  PAIRING_ATTEMPT_MESSAGE,
  PAIRING_CLAIM_MS,
  createHandshake,
  deviceOf,
  handshakeChannel,
  helloMessage,
  readHandshake,
  readyMessage,
  rejectMessage,
  relayBackoffMs,
  secureOffer,
  sessionChannel,
  upsertPairing,
  verifyHelloProof,
  withPairingToken,
  type HandshakeSession,
  type RemoteDevice,
  type RemotePairing,
} from './pairing';
import type { RelayConfig, RealtimeListener } from './realtime';

export type RelayPhase = 'off' | 'pairing' | 'joining' | 'connected' | 'reconnecting' | 'unconfigured';

export interface RelaySnapshot {
  phase: RelayPhase;
  code: string | null;
  expiresAt: number | null;
  paired: boolean;
  /** Set when a peer's protocol number is outside the range this build runs. */
  notice?: string | null;
  /** Set after the key exchange checks out, until the person at the TV allows it. */
  pending?: { device: RemoteDevice; name: string | null; sas: string } | null;
}

export interface RelayLink {
  send: (payload: unknown) => void;
  close: () => void;
}

/** One TCP connection from a phone on the local network. */
export interface LanPeer {
  send: (payload: unknown) => void;
  close: () => void;
}

export interface LanPeerHandle {
  receive: (payload: unknown) => void;
  closed: () => void;
}

export type RemoteVia = 'lan' | 'relay';

export interface RemoteDeviceStatus {
  pairingId: string;
  device: RemoteDevice;
  name: string | null;
  pairedAt: number;
  connected: boolean;
  via: RemoteVia | null;
  /** Protocol number from pairing. 1 when the record was saved by an older build. */
  proto: number;
}

/** Who sent a command. Acks go back to the same controller. */
export interface RemoteSource {
  pairingId: string;
  device: RemoteDevice;
  via: RemoteVia;
}

/** A relay envelope on the local network names its pairing, because one port serves every phone. */
export type LanEnvelope = RelayEnvelope & { pid: string };

export interface TvRelayDeps {
  now: () => number;
  randomBytes: (count: number) => Uint8Array;
  config: RelayConfig | null;
  /** Store one new or changed pairing. */
  save: (pairing: RemotePairing) => void;
  /** Forget every pairing. */
  clear: () => void;
  /** Forget one pairing. Without it the hub clears and saves the rest. */
  remove?: (pairingId: string) => void;
  open: (channel: string, listener: RealtimeListener) => RelayLink;
  schedule: (ms: number, fn: () => void) => { cancel: () => void };
}

interface LanConnection {
  peer: LanPeer;
  pairingId: string | null;
}

interface PairedSession {
  pairing: RemotePairing;
  link: RelayLink | null;
  generation: number;
  joined: boolean;
  attempt: number;
  retry: { cancel: () => void } | null;
  seen: Map<string, number>;
  lan: Set<LanConnection>;
}

const INITIAL: RelaySnapshot = { phase: 'off', code: null, expiresAt: null, paired: false };

/** After a `bye`, keep the transports this long so the line leaves before the socket closes. */
export const BYE_LINGER_MS = 300;

export class TvRelay {
  snapshot: RelaySnapshot = { ...INITIAL };

  private handshake: HandshakeSession | null = null;
  private handshakeLink: RelayLink | null = null;
  private handshakeGeneration = 0;
  private handshakeAttempt = 0;
  private handshakeRetry: { cancel: () => void } | null = null;
  private sessions = new Map<string, PairedSession>();
  private joiningId: string | null = null;
  private lanPeers = new Set<LanConnection>();
  private seq = 0;
  private expiry: { cancel: () => void } | null = null;
  private booted = false;
  private stopped = false;
  private pending: 'soft' | 'force' | null = null;
  private lastDevices = '';
  private notice: string | null = null;
  private admission: { record: RemotePairing; lan: LanConnection | null; reply: (message: unknown) => void; sas: string } | null = null;
  private claimTimer: { cancel: () => void } | null = null;

  constructor(
    private readonly deps: TvRelayDeps,
    private readonly onCommand: (line: string, from: RemoteSource) => void,
    private readonly onChange: (snapshot: RelaySnapshot) => void,
    private readonly onDevices?: (devices: RemoteDeviceStatus[]) => void,
  ) {}

  /** Load saved pairings. A single record is what the watch-only build stored. */
  start(stored: RemotePairing | readonly RemotePairing[] | null): void {
    if (this.stopped) return;
    this.booted = true;
    const list = stored == null ? [] : Array.isArray(stored) ? stored : [stored as RemotePairing];
    for (const pairing of list) this.addSession(pairing);
    this.refresh(true);
    if (this.pending) {
      const force = this.pending === 'force';
      this.pending = null;
      this.startPairing(force);
    }
  }

  /** `force` replaces a live code. A soft start keeps a saved pairing and a live code. */
  startPairing(force = false): void {
    if (this.stopped) return;
    if (!this.booted) {
      this.pending = force ? 'force' : this.pending ?? 'soft';
      return;
    }
    const live = this.handshake !== null && this.handshake.expiresAt > this.deps.now();
    if (!force && live) return;
    if (!force && this.sessions.size > 0 && !this.handshake) return;
    this.closeHandshake();
    this.notice = null;
    const created = createHandshake(this.deps.now(), this.deps.randomBytes);
    if (!created) {
      this.refresh(true, 'unconfigured');
      return;
    }
    this.handshake = withPairingToken(created, this.deps.randomBytes);
    this.refresh(true);
    this.armExpiry(created.expiresAt);
    if (!this.deps.config) return;
    this.handshakeAttempt = 0;
    this.openHandshake(created.code);
  }

  /** Stop showing a code. Paired controllers stay connected. */
  stopPairing(): void {
    if (this.stopped || !this.handshake) return;
    this.closeHandshake();
    this.refresh(true);
  }

  /** The live code's QR token, for the TV's QR code. */
  pairingToken(): string | null {
    return this.handshake?.token ?? null;
  }

  /** Watch-side helper used by tests: build a hello the TV session understands. */
  static hello(nonce: string, eph: string, role: 'phone' | 'watch' = 'watch') {
    return helloMessage(nonce, { role, eph });
  }

  /** The person at the TV allows or refuses the controller that just finished the exchange. */
  confirmPending(allow: boolean): void {
    const pending = this.admission;
    if (!pending || this.stopped) return;
    this.admission = null;
    if (!allow) {
      pending.reply(rejectMessage('tv', 2, 'denied'));
      this.releaseClaim();
      this.notice = null;
      this.refresh(true);
      return;
    }
    const lan = pending.lan;
    pending.reply(readyMessage(pending.record.pairingId));
    this.closeHandshake();
    this.admit(pending.record);
    if (lan) {
      const session = this.sessions.get(pending.record.pairingId);
      if (session) {
        lan.pairingId = pending.record.pairingId;
        session.lan.add(lan);
      }
    }
    this.refresh(true);
  }

  /** Send one line to every paired controller that is connected. */
  send(line: string): void {
    for (const session of this.sessions.values()) this.sendSession(session, line);
  }

  /** Send one line to one controller. */
  sendTo(pairingId: string, line: string): void {
    const session = this.sessions.get(pairingId);
    if (session) this.sendSession(session, line);
  }

  devices(): RemoteDeviceStatus[] {
    return [...this.sessions.values()].map((session) => {
      const lan = session.lan.size > 0;
      return {
        pairingId: session.pairing.pairingId,
        device: deviceOf(session.pairing),
        name: session.pairing.name ?? null,
        pairedAt: session.pairing.pairedAt,
        connected: lan || session.joined,
        via: lan ? 'lan' : session.joined ? 'relay' : null,
        proto: session.pairing.proto ?? 1,
      };
    });
  }

  /**
   * Forget one controller, or every controller when no id is given. The
   * controller is told with a signed `bye` first, so a phone drops the pairing
   * too. A watch ignores it.
   */
  forget(pairingId?: string): void {
    if (this.stopped) return;
    if (pairingId === undefined) {
      for (const session of this.sessions.values()) this.sendSession(session, encodeMessage({ v: 1, type: 'bye' }));
      for (const id of [...this.sessions.keys()]) this.dropSession(id, true);
      this.closeHandshake();
      this.deps.clear();
      this.refresh(true);
      return;
    }
    const session = this.sessions.get(pairingId);
    if (!session) return;
    this.sendSession(session, encodeMessage({ v: 1, type: 'bye' }));
    this.dropSession(pairingId, true);
    this.persistRemoval(pairingId);
    this.refresh(true);
  }

  stop(): void {
    this.stopped = true;
    this.closeHandshake();
    for (const id of [...this.sessions.keys()]) this.dropSession(id);
    for (const conn of this.lanPeers) safeClose(conn.peer);
    this.lanPeers.clear();
  }

  /**
   * A phone opened a socket on the TV's local-network port. It either runs the
   * handshake (with the QR proof) or sends envelopes for a saved pairing.
   */
  acceptLan(peer: LanPeer): LanPeerHandle {
    const conn: LanConnection = { peer, pairingId: null };
    if (this.stopped) {
      safeClose(peer);
      return { receive: () => undefined, closed: () => undefined };
    }
    this.lanPeers.add(conn);
    return {
      receive: (payload) => {
        if (this.stopped || !this.lanPeers.has(conn)) return;
        this.onLanPayload(conn, payload);
      },
      closed: () => {
        this.lanPeers.delete(conn);
        if (conn.pairingId) this.sessions.get(conn.pairingId)?.lan.delete(conn);
        this.refresh();
      },
    };
  }

  private onLanPayload(conn: LanConnection, payload: unknown): void {
    if (isRecord(payload) && typeof payload.kind === 'string') {
      // The LAN handshake has no code, so the QR proof is required.
      this.onHandshake(payload, (message) => conn.peer.send(message), true, conn);
      return;
    }
    const version = relayVersionFault(payload);
    if (version != null) {
      this.notePeerVersion(version, 'phone');
      return;
    }
    if (!isRecord(payload) || typeof payload.pid !== 'string') return;
    const session = this.sessions.get(payload.pid);
    if (!session) return;
    if (conn.pairingId && conn.pairingId !== payload.pid) return;
    const body = openRelay(session.pairing.secret, payload, this.deps.now(), session.seen);
    if (!body) return;
    if (!conn.pairingId) {
      conn.pairingId = payload.pid;
      session.lan.add(conn);
      this.refresh();
    }
    this.onBody(session, body, 'lan');
  }

  private onHandshake(
    payload: unknown,
    reply: (message: unknown) => void,
    requireProof: boolean,
    lan: LanConnection | null,
  ): void {
    const handshake = this.handshake;
    if (!handshake || handshake.expiresAt <= this.deps.now() || this.admission) return;
    const read = readHandshake(payload);
    if (!read.ok) {
      if (read.reason === 'version') {
        const other: RemotePeer = handshakePeer(payload);
        const device = outdatedPeer(read.version, 'tv', other);
        this.notice = updateAppMessage(device);
        reply(rejectMessage(device, read.version));
        this.refresh(true);
      }
      return;
    }
    const message = read.message;
    if (message.kind === 'reject' || message.kind === 'ready') return;
    if (message.kind === 'hello') {
      this.onHello(handshake, message, reply, requireProof);
      return;
    }
    if (message.kind !== 'accept') return;
    this.onAccept(handshake, message, reply, lan);
  }

  private onHello(
    handshake: HandshakeSession,
    message: Extract<ReturnType<typeof readHandshake>, { ok: true }>['message'] & { kind: 'hello' },
    reply: (message: unknown) => void,
    requireProof: boolean,
  ): void {
    if (!message.eph || !message.role) return;
    if (handshake.watchNonce) {
      if (message.nonce === handshake.watchNonce && handshake.cachedOffer) reply(handshake.cachedOffer);
      return;
    }
    if (handshake.attempts >= PAIRING_ATTEMPT_LIMIT) {
      this.notice = PAIRING_ATTEMPT_MESSAGE;
      this.refresh(true);
      this.startPairing(true);
      this.notice = PAIRING_ATTEMPT_MESSAGE;
      this.refresh(true);
      return;
    }
    let proven = false;
    if (message.proof) {
      if (!handshake.token || !verifyHelloProof(handshake.token, message.nonce, message.proof, message.eph)) return;
      proven = true;
    }
    if (requireProof && !proven) return;
    const controllerPublic = publicKeyFromHex(message.eph);
    const keys = controllerPublic ? exchangeKeyPair(this.deps.randomBytes) : null;
    if (!controllerPublic || !keys) return;
    const claimToken = proven ? (handshake.token ?? null) : null;
    const fields: PairTranscriptFields = {
      code: handshake.code,
      role: message.role,
      nonce: message.nonce,
      controllerPublic,
      tvPublic: keys.publicKey,
      pairingId: handshake.pairingId,
      token: claimToken,
    };
    const derived = derivePairKeys(keys.privateKey, controllerPublic, fields);
    if (!derived) return;
    const transcript = pairTranscript(fields);
    const offer = secureOffer(handshake.pairingId, hexEncode(keys.publicKey), confirmTag(derived.macKey, 'offer', transcript));
    const secret = hexEncode(derived.sessionSecret);
    this.notice = null;
    this.handshake = {
      ...handshake,
      watchNonce: message.nonce,
      peerVersion: message.v,
      proven,
      attempts: handshake.attempts + 1,
      role: message.role,
      device: message.role === 'phone' ? 'phone' : undefined,
      name: message.name,
      controllerPublic: message.eph,
      tvPublic: hexEncode(keys.publicKey),
      tvPrivate: hexEncode(keys.privateKey),
      claimToken,
      cachedOffer: offer,
      secret,
    };
    this.armClaim();
    reply(offer);
  }

  private onAccept(
    handshake: HandshakeSession,
    message: Extract<ReturnType<typeof readHandshake>, { ok: true }>['message'] & { kind: 'accept' },
    reply: (message: unknown) => void,
    lan: LanConnection | null,
  ): void {
    if (!handshake.watchNonce || message.nonce !== handshake.watchNonce) return;
    if (message.pairingId !== handshake.pairingId || !message.conf) return;
    if (!handshake.tvPrivate || !handshake.controllerPublic || !handshake.role || !handshake.tvPublic) return;
    const tvPrivate = publicKeyFromHex(handshake.tvPrivate);
    const controllerPublic = publicKeyFromHex(handshake.controllerPublic);
    const tvPublic = publicKeyFromHex(handshake.tvPublic);
    // publicKeyFromHex only checks length. The TV private key is 32 bytes too.
    if (!tvPrivate || !controllerPublic || !tvPublic) return;
    const fields: PairTranscriptFields = {
      code: handshake.code,
      role: handshake.role,
      nonce: handshake.watchNonce,
      controllerPublic,
      tvPublic,
      pairingId: handshake.pairingId,
      token: handshake.claimToken ?? null,
    };
    const derived = derivePairKeys(tvPrivate, controllerPublic, fields);
    if (!derived || !confirmTagMatches(derived.macKey, 'accept', pairTranscript(fields), message.conf)) {
      this.releaseClaim();
      return;
    }
    const sas = comparisonCode(tvPrivate, controllerPublic, {
      role: handshake.role,
      nonce: handshake.watchNonce,
      controllerPublic,
      tvPublic,
      pairingId: handshake.pairingId,
    });
    if (!sas) {
      this.releaseClaim();
      return;
    }
    const record: RemotePairing = {
      pairingId: handshake.pairingId,
      secret: hexEncode(derived.sessionSecret),
      pairedAt: this.deps.now(),
      proto: 2,
    };
    if (handshake.role === 'phone') record.device = 'phone';
    if (handshake.name) record.name = handshake.name;
    this.claimTimer?.cancel();
    this.claimTimer = null;
    this.admission = { record, lan, reply, sas };
    this.refresh(true);
  }

  private armClaim(): void {
    this.claimTimer?.cancel();
    this.claimTimer = this.deps.schedule(PAIRING_CLAIM_MS, () => {
      this.claimTimer = null;
      if (this.admission || !this.handshake?.watchNonce) return;
      this.releaseClaim();
    });
  }

  private releaseClaim(): void {
    this.claimTimer?.cancel();
    this.claimTimer = null;
    if (!this.handshake) return;
    this.handshake = {
      ...this.handshake,
      watchNonce: null,
      controllerPublic: undefined,
      tvPublic: undefined,
      tvPrivate: undefined,
      claimToken: undefined,
      cachedOffer: undefined,
      role: undefined,
    };
  }

  private admit(record: RemotePairing): void {
    const before = [...this.sessions.values()].map((session) => session.pairing);
    const after = upsertPairing(before, record);
    for (const old of before) {
      if (!after.some((item) => item.pairingId === old.pairingId)) {
        this.dropSession(old.pairingId);
        this.persistRemoval(old.pairingId);
      }
    }
    this.deps.save(record);
    this.joiningId = this.deps.config ? record.pairingId : null;
    this.addSession(record);
  }

  private addSession(pairing: RemotePairing): void {
    if (this.sessions.has(pairing.pairingId)) return;
    const session: PairedSession = {
      pairing,
      link: null,
      generation: 0,
      joined: false,
      attempt: 0,
      retry: null,
      seen: new Map(),
      lan: new Set(),
    };
    this.sessions.set(pairing.pairingId, session);
    if (this.deps.config) this.openSession(session);
  }

  private openSession(session: PairedSession): void {
    const gen = ++session.generation;
    const id = session.pairing.pairingId;
    session.link = this.deps.open(sessionChannel(id), {
      joined: () => {
        if (!this.live(session, gen)) return;
        session.joined = true;
        session.attempt = 0;
        if (this.joiningId === id) this.joiningId = null;
        this.refresh();
      },
      message: (payload) => {
        if (!this.live(session, gen)) return;
        const version = relayVersionFault(payload);
        if (version != null) {
          this.notePeerVersion(version, deviceOf(session.pairing));
          return;
        }
        const body = openRelay(session.pairing.secret, payload, this.deps.now(), session.seen);
        if (body) this.onBody(session, body, 'relay');
      },
      closed: () => {
        if (!this.live(session, gen)) return;
        session.link = null;
        session.joined = false;
        session.attempt += 1;
        session.retry?.cancel();
        session.retry = this.deps.schedule(relayBackoffMs(session.attempt), () => {
          session.retry = null;
          if (this.live(session, gen)) this.openSession(session);
        });
        this.refresh();
      },
    });
  }

  private live(session: PairedSession, gen: number): boolean {
    return !this.stopped && session.generation === gen && this.sessions.get(session.pairing.pairingId) === session;
  }

  private onBody(session: PairedSession, body: string, via: RemoteVia): void {
    const message = decodeMessage(body);
    if (message?.type === 'bye') {
      const id = session.pairing.pairingId;
      this.dropSession(id);
      this.persistRemoval(id);
      this.refresh(true);
      return;
    }
    this.onCommand(body, { pairingId: session.pairing.pairingId, device: deviceOf(session.pairing), via });
  }

  private sendSession(session: PairedSession, line: string): void {
    const body = line.endsWith('\n') ? line.slice(0, -1) : line;
    const useLan = session.lan.size > 0;
    if (!useLan && (!session.link || !session.joined)) return;
    this.seq += 1;
    const sealed = sealRelay(session.pairing.secret, body, this.seq, this.deps.now());
    if (!sealed) return;
    if (useLan) {
      const framed: LanEnvelope = { ...sealed, pid: session.pairing.pairingId };
      for (const conn of session.lan) conn.peer.send(framed);
      return;
    }
    session.link?.send(sealed);
  }

  /** `linger` keeps the sockets open briefly so a `bye` sent just before can leave. */
  private dropSession(pairingId: string, linger = false): void {
    const session = this.sessions.get(pairingId);
    if (!session) return;
    this.sessions.delete(pairingId);
    session.generation += 1;
    session.retry?.cancel();
    session.retry = null;
    const link = session.link;
    session.link = null;
    const peers = [...session.lan];
    for (const conn of peers) this.lanPeers.delete(conn);
    session.lan.clear();
    if (this.joiningId === pairingId) this.joiningId = null;
    const close = () => {
      link?.close();
      for (const conn of peers) safeClose(conn.peer);
    };
    if (linger && !this.stopped) this.deps.schedule(BYE_LINGER_MS, close);
    else close();
  }

  private persistRemoval(pairingId: string): void {
    if (this.deps.remove) {
      this.deps.remove(pairingId);
      return;
    }
    this.deps.clear();
    for (const session of this.sessions.values()) this.deps.save(session.pairing);
  }

  private openHandshake(code: string): void {
    const gen = ++this.handshakeGeneration;
    this.handshakeLink = this.deps.open(handshakeChannel(code), {
      joined: () => {
        if (gen !== this.handshakeGeneration || this.stopped) return;
        this.handshakeAttempt = 0;
      },
      message: (payload) => {
        if (gen !== this.handshakeGeneration || this.stopped) return;
        this.onHandshake(payload, (message) => this.handshakeLink?.send(message), false, null);
      },
      closed: () => {
        if (gen !== this.handshakeGeneration || this.stopped) return;
        this.handshakeLink = null;
        this.handshakeAttempt += 1;
        const handshake = this.handshake;
        if (!handshake) return;
        if (handshake.expiresAt <= this.deps.now()) {
          this.startPairing(true);
          return;
        }
        this.handshakeRetry?.cancel();
        this.handshakeRetry = this.deps.schedule(relayBackoffMs(this.handshakeAttempt), () => {
          this.handshakeRetry = null;
          if (!this.stopped && this.handshake === handshake) this.openHandshake(handshake.code);
        });
      },
    });
  }

  private closeHandshake(): void {
    this.handshake = null;
    this.admission = null;
    this.claimTimer?.cancel();
    this.claimTimer = null;
    this.handshakeGeneration += 1;
    this.handshakeRetry?.cancel();
    this.handshakeRetry = null;
    this.cancelExpiry();
    const link = this.handshakeLink;
    this.handshakeLink = null;
    link?.close();
  }

  private armExpiry(expiresAt: number): void {
    this.cancelExpiry();
    const delay = Math.max(0, expiresAt - this.deps.now());
    this.expiry = this.deps.schedule(delay, () => {
      this.expiry = null;
      if (this.stopped || !this.handshake) return;
      this.startPairing(true);
    });
  }

  private cancelExpiry(): void {
    this.expiry?.cancel();
    this.expiry = null;
  }

  private notePeerVersion(peerVersion: number, other: RemoteDevice): void {
    const peer: RemotePeer = other === 'phone' ? 'phone' : 'watch';
    this.notice = updateAppMessage(outdatedPeer(peerVersion, 'tv', peer));
    this.refresh(true);
  }

  private phase(): RelayPhase {
    const configured = this.deps.config !== null;
    if (this.handshake) return configured ? 'pairing' : 'unconfigured';
    if (this.joiningId) return 'joining';
    for (const session of this.sessions.values()) {
      if (session.joined || session.lan.size > 0) return 'connected';
    }
    if (this.sessions.size > 0) return configured ? 'reconnecting' : 'unconfigured';
    return 'off';
  }

  private refresh(force = false, override?: RelayPhase): void {
    const next: RelaySnapshot = {
      phase: override ?? this.phase(),
      code: this.handshake?.code ?? null,
      expiresAt: this.handshake?.expiresAt ?? null,
      paired: this.sessions.size > 0,
      notice: this.notice,
      pending: this.admission
        ? {
            device: this.admission.record.device === 'phone' ? 'phone' : 'watch',
            name: this.admission.record.name ?? null,
            sas: this.admission.sas,
          }
        : null,
    };
    const pendingKey = next.pending ? `${next.pending.device}:${next.pending.name ?? ''}:${next.pending.sas}` : '';
    const previousPending = this.snapshot.pending
      ? `${this.snapshot.pending.device}:${this.snapshot.pending.name ?? ''}:${this.snapshot.pending.sas}`
      : '';
    const changed =
      next.phase !== this.snapshot.phase ||
      next.code !== this.snapshot.code ||
      next.expiresAt !== this.snapshot.expiresAt ||
      next.paired !== this.snapshot.paired ||
      next.notice !== this.snapshot.notice ||
      pendingKey !== previousPending;
    this.snapshot = next;
    if (changed || force) this.onChange({ ...next });
    if (this.onDevices) {
      const devices = this.devices();
      const key = JSON.stringify(devices);
      if (key !== this.lastDevices || force) {
        this.lastDevices = key;
        this.onDevices(devices);
      }
    }
  }
}

/** The same hub under the name the phone remote work uses. */
export { TvRelay as RemoteHub };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function handshakePeer(payload: unknown): RemotePeer {
  if (!isRecord(payload)) return 'watch';
  if (payload.device === 'phone' || payload.role === 'phone') return 'phone';
  return 'watch';
}

function safeClose(peer: { close: () => void }): void {
  try {
    peer.close();
  } catch {
    // Already closed.
  }
}
