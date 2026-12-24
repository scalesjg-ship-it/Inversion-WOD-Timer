/**
 * Remote-control link between a TV and a controller (Apple Watch or phone).
 * The TV is always the clock.
 *
 * One JSON object per line. The same lines travel over the Apple TV 4K watch
 * link, the local-network socket, and inside signed relay envelopes.
 *
 * `v` is the protocol number. This build speaks `REMOTE_PROTOCOL_VERSION` and
 * still runs every in-range message down to `REMOTE_PROTOCOL_MIN`. Hello,
 * offer, and state carry `cap`, the capabilities the sender implements.
 * Command, ack, event, presets, bye, beat, ping, and pong stay on version 1
 * so an older peer's `v === 1` check still passes.
 *
 * What an older peer sees
 * - Version-1 commands and acks still run. State is rewritten to version 1 for a peer that
 *   announced version 1 (a saved pairing with no version counts as 1). The
 *   capabilities list is left on that object; an older decoder ignores fields
 *   it does not know, so the clock still updates.
 * - Hello, offer, and state from this build are version 2. An older peer
 *   requires `v === 1` and drops a version-2 line with no message of its own.
 *   An older TV therefore never answers a version-2 hello. The new phone or
 *   watch waits, then shows "That code was not accepted". It cannot tell an
 *   older TV from a wrong code, because the older TV stays silent.
 * - A version-1 hello is too old for the key exchange. This build does not
 *   send a secret. It shows the update line and sends `reject`. An older
 *   watch ignores `reject` and then shows "That code was not accepted".
 * - A version outside 1...2 is not dropped quietly. This build shows
 *   "Update Anthem Gym Timer on your TV / phone / Apple Watch" and sends
 *   `{v:1, kind:"reject", reason:"version", device}`. An older peer ignores
 *   `reject` (it is not a kind it knows) and does not show that line.
 *
 * An unknown command name with a real id is a command, and the TV answers
 * `{ok:false, action:"ignore"}`. `back`, `menu`, and `exit` are TV remote
 * keys and are still not commands. Swift mirrors the watch subset in
 * modules/americana-watch-link/ios/WatchWire.swift.
 */

import { PRODUCT_NAME } from '../productName';

/** Highest protocol number this build writes on hello, offer, and state. */
export const REMOTE_PROTOCOL_VERSION = 2;
/** Oldest protocol number whose timer messages this build still runs. */
export const REMOTE_PROTOCOL_MIN = 1;
export const REMOTE_SERVICE_NAME = 'Americana-Timer';
export const REMOTE_MAX_BYTES = 4096;

/**
 * Capabilities advertised on hello, offer, and state. An older peer omits
 * the list; treat that as the legacy clock (state + the four watch commands).
 */
export const REMOTE_CAPABILITIES = [
  'state',
  'watch-commands',
  'phone-commands',
  'presets',
  'sync',
  'beat',
] as const;
export type RemoteCapability = (typeof REMOTE_CAPABILITIES)[number];

export type RemotePeer = 'tv' | 'phone' | 'watch';

const CAPABILITY_NAME = /^[a-z][a-z0-9-]{0,31}$/;

export function protocolInRange(version: number): boolean {
  return Number.isInteger(version) && version >= REMOTE_PROTOCOL_MIN && version <= REMOTE_PROTOCOL_VERSION;
}

/** The side that has to be updated. A peer above our max means this build is the old one. */
export function outdatedPeer(peerVersion: number, local: RemotePeer, other: RemotePeer): RemotePeer {
  if (peerVersion > REMOTE_PROTOCOL_VERSION) return local;
  return other;
}

export function updateAppMessage(device: RemotePeer): string {
  const label = device === 'watch' ? 'Apple Watch' : device === 'phone' ? 'phone' : 'TV';
  return `Update ${PRODUCT_NAME} on your ${label}`;
}

export function ourCapabilities(): RemoteCapability[] {
  return [...REMOTE_CAPABILITIES];
}

export const REMOTE_PHASES = ['idle', 'getReady', 'work', 'rest', 'finished'] as const;
export type RemotePhase = (typeof REMOTE_PHASES)[number];

/** What an Apple Watch can send. WatchWire.swift allows exactly these. */
export const WATCH_COMMAND_NAMES = ['start', 'pause', 'resume', 'reset'] as const;

/**
 * Every command a controller can send. A phone adds seeking, rounds, presets,
 * and `sync`, which asks the TV for the current state and preset list.
 * `back`, `menu`, and `exit` are TV remote keys and are never commands.
 */
export const REMOTE_COMMANDS = [
  ...WATCH_COMMAND_NAMES,
  'seekBack',
  'seekForward',
  'previousRound',
  'nextRound',
  'preset',
  'sync',
  'countRound',
  'undoRound',
  'setReps',
  'adopt',
  'setBrand',
  'logoBegin',
  'logoChunk',
  'logoEnd',
] as const;
export type RemoteCommandName = (typeof REMOTE_COMMANDS)[number];

export const REMOTE_EVENTS = ['phase', 'round', 'finished'] as const;
export type RemoteEventName = (typeof REMOTE_EVENTS)[number];

export const REMOTE_PRIMARIES = ['start', 'pause', 'resume'] as const;
export type RemotePrimary = (typeof REMOTE_PRIMARIES)[number];

/** Seconds one seek command moves the clock. Matches the Siri Remote and Fire TV remote. */
export const REMOTE_SEEK_SECONDS = 10;

/** Highest rep count a phone can set. Matches MAX_REPS in src/timer/roundCounter.ts. */
export const REMOTE_MAX_REPS = 999;

/** Presets listed in one message. The list must fit in one line under REMOTE_MAX_BYTES. */
export const REMOTE_PRESET_LIMIT = 24;

export interface RemoteState {
  v: 1 | 2;
  type: 'state';
  seq: number;
  phase: RemotePhase;
  running: boolean;
  paused: boolean;
  timeText: string;
  phaseText: string;
  roundText: string;
  round: number;
  totalRounds: number;
  primary: RemotePrimary;
  canReset: boolean;
  /** Phone only. Phase ink on the TV as #RRGGBB. */
  color?: string;
  /** Phone only. The timer's name, for example "Boxing" or "AMRAP 12:00". */
  label?: string;
  /** Phone only. False when no timer is open on the TV. */
  active?: boolean;
  /** Phone only. ±10 s is meaningful (the clock has left idle). */
  canSeek?: boolean;
  /** Phone only. The timer has more than one round to step between. */
  canStep?: boolean;
  /** Phone only. Where the TV listens on the local network, `ip:port`. */
  lan?: string;
  /** Phone only. AMRAP or For Time: a round can be counted now. */
  canCount?: boolean;
  /** Phone only. Rounds counted so far. */
  counted?: number;
  /** Phone only. Reps entered past the last full round. */
  reps?: number;
  /** Phone only. "Round 4 · 1:12", or the finish line "5 rounds + 12 reps". */
  countText?: string;
  /** Phone only. Workout elapsed milliseconds when `wall` was sampled. */
  elapsedMs?: number;
  /** Phone only. This TV's clock when the snapshot was taken. */
  wall?: number;
  /** Phone only. Id of the command this snapshot is answering. */
  echo?: string;
  /** Phone only. This TV applies absolute timestamps and `adopt`. */
  sync?: boolean;
  /** Phone only. Gym name, so the phone can label the row. */
  tvName?: string;
  /** Capabilities this sender implements. Absent on a legacy version-1 peer. */
  cap?: string[];
}

export interface RemoteEvent {
  v: 1 | 2;
  type: 'event';
  seq: number;
  name: RemoteEventName;
  phase: RemotePhase;
  round: number;
  totalRounds: number;
}

export interface RemoteCommand {
  v: 1 | 2;
  type: 'command';
  id: string;
  name: RemoteCommandName | 'unknown';
  /**
   * Set when `name` is `unknown`: the command token the peer sent.
   * The TV acknowledges it with `ok: false` instead of dropping the line.
   */
  unknown?: string;
  /** Only with `preset`. */
  presetId?: string;
  /** Only with `setReps`. 0 clears. */
  reps?: number;
  /**
   * TV clock milliseconds when the action should apply. Optional.
   * An older TV ignores it and runs the command when the line arrives.
   * On `adopt`, this is the session anchor, which may be seconds ago.
   */
  at?: number;
  /** Only with `adopt`. Workout elapsed at `at`. */
  elapsedMs?: number;
  /** Only with `adopt`. */
  running?: boolean;
  /** Only with `adopt`. */
  paused?: boolean;
  /** Only with `setBrand`. */
  gymName?: string;
  /** Only with `logoBegin`, `logoChunk`, and `logoEnd`. */
  transfer?: string;
  /** Only with `logoBegin`. */
  chunks?: number;
  /** Only with `logoBegin`. */
  bytes?: number;
  /** Only with `logoBegin`. */
  mime?: 'jpeg' | 'png';
  /** Only with `logoChunk`. */
  index?: number;
  /** Only with `logoChunk`. Base64 slice. */
  data?: string;
}

export type RemoteAckAction = RemoteCommandName | 'ignore';

export interface RemoteAck {
  v: 1 | 2;
  type: 'ack';
  id: string;
  ok: boolean;
  action: RemoteAckAction;
}

export interface RemotePresetItem {
  id: string;
  name: string;
  detail: string;
}

/** The TV's one-tap setups. Built-in interval presets first, then saved ones. */
export interface RemotePresets {
  v: 1 | 2;
  type: 'presets';
  seq: number;
  items: RemotePresetItem[];
}

/** Either side is unpairing. The other side forgets the pairing. */
export interface RemoteBye {
  v: 1 | 2;
  type: 'bye';
}

/** Ask the peer to show the update line. Version 1 so a peer that reads `v` can see the type. */
export interface RemoteNotice {
  v: 1 | 2;
  type: 'notice';
  code: 'update';
  device: RemotePeer;
}

/**
 * A phone telling the TV that a beat happened.
 * `t` is the phone's clock in milliseconds. `bpm` is the tempo it estimated.
 * This is timing only. Audio is never put on the link. The watch ignores it.
 */
export interface RemoteBeat {
  v: 1 | 2;
  type: 'beat';
  t: number;
  bpm: number;
}

/** Phone → TV. `t` is the phone clock. The TV answers with `pong`. An older TV ignores this. */
export interface RemotePing {
  v: 1 | 2;
  type: 'ping';
  id: string;
  t: number;
}

/** TV → phone. `echo` is the ping's `t`. `recv` and `t` are the TV clock. */
export interface RemotePong {
  v: 1 | 2;
  type: 'pong';
  id: string;
  echo: number;
  recv: number;
  t: number;
}

export type RemoteMessage =
  | RemoteState
  | RemoteEvent
  | RemoteCommand
  | RemoteAck
  | RemotePresets
  | RemoteBye
  | RemoteBeat
  | RemotePing
  | RemotePong
  | RemoteNotice;

export type MessageRead =
  | { ok: true; message: RemoteMessage }
  | { ok: false; reason: 'version'; version: number }
  | { ok: false; reason: 'malformed' };

export function updateNotice(device: RemotePeer): RemoteNotice {
  return { v: 1, type: 'notice', code: 'update', device };
}

const PHASES = new Set<string>(REMOTE_PHASES);
const COMMANDS = new Set<string>(REMOTE_COMMANDS);
const EVENTS = new Set<string>(REMOTE_EVENTS);
const PRIMARIES = new Set<string>(REMOTE_PRIMARIES);
const COLOR = /^#[0-9a-fA-F]{6}$/;
const LAN = /^\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}:\d{1,5}$/;
const PRESET_ID = /^[A-Za-z0-9_.:-]{1,64}$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isPhase(value: unknown): value is RemotePhase {
  return typeof value === 'string' && PHASES.has(value);
}

function isCount(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 1_000_000;
}

function isShortText(value: unknown, max = 80): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= max;
}

function isCommandId(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= 64;
}

export function isPresetId(value: unknown): value is string {
  return typeof value === 'string' && PRESET_ID.test(value);
}

export function isCommandName(value: unknown): value is RemoteCommandName {
  return typeof value === 'string' && COMMANDS.has(value);
}

export function utf8Size(text: string): number {
  let size = 0;
  for (const char of text) {
    const code = char.codePointAt(0) ?? 0;
    if (code <= 0x7f) size += 1;
    else if (code <= 0x7ff) size += 2;
    else if (code <= 0xffff) size += 3;
    else size += 4;
  }
  return size;
}

export function encodeMessage(message: RemoteMessage): string {
  return `${JSON.stringify(message)}\n`;
}

/**
 * A version-1 peer drops any line whose `v` is not 1. Rewrite newer messages
 * before sending them to one. Capabilities stay on the object; that peer
 * ignores fields it does not know.
 */
export function encodeForPeer(message: RemoteMessage, peerVersion: number): string {
  if (peerVersion >= REMOTE_PROTOCOL_VERSION || message.v === 1) return encodeMessage(message);
  return encodeMessage({ ...message, v: 1 });
}

export function readMessage(line: string): MessageRead {
  const text = line.endsWith('\n') ? line.slice(0, -1) : line;
  if (text.length === 0) return { ok: false, reason: 'malformed' };
  if (utf8Size(text) > REMOTE_MAX_BYTES) return { ok: false, reason: 'malformed' };
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { ok: false, reason: 'malformed' };
  }
  if (!isRecord(parsed) || typeof parsed.v !== 'number' || !Number.isInteger(parsed.v)) {
    return { ok: false, reason: 'malformed' };
  }
  if (!protocolInRange(parsed.v)) return { ok: false, reason: 'version', version: parsed.v };
  const message = decodeRecord(parsed);
  if (!message) return { ok: false, reason: 'malformed' };
  return { ok: true, message };
}

export function decodeMessage(line: string): RemoteMessage | null {
  const read = readMessage(line);
  return read.ok ? read.message : null;
}

function decodeRecord(parsed: Record<string, unknown>): RemoteMessage | null {
  switch (parsed.type) {
    case 'state':
      return decodeState(parsed);
    case 'event':
      return decodeEvent(parsed);
    case 'command':
      return decodeCommand(parsed);
    case 'ack':
      return decodeAck(parsed);
    case 'presets':
      return decodePresets(parsed);
    case 'bye':
      return { v: wireVersion(parsed), type: 'bye' };
    case 'beat':
      return decodeBeat(parsed);
    case 'ping':
      return decodePing(parsed);
    case 'pong':
      return decodePong(parsed);
    case 'notice':
      return decodeNotice(parsed);
    default:
      return null;
  }
}

function wireVersion(value: Record<string, unknown>): 1 | 2 {
  return value.v === 2 ? 2 : 1;
}

function readCapabilities(value: unknown): string[] | undefined {
  if (!Array.isArray(value) || value.length === 0 || value.length > 16) return undefined;
  const out: string[] = [];
  for (const item of value) {
    if (typeof item !== 'string' || !CAPABILITY_NAME.test(item) || out.includes(item)) return undefined;
    out.push(item);
  }
  return out;
}

function decodeState(value: Record<string, unknown>): RemoteState | null {
  if (!isCount(value.seq) || !isPhase(value.phase)) return null;
  if (typeof value.running !== 'boolean' || typeof value.paused !== 'boolean') return null;
  if (!isShortText(value.timeText) || !isShortText(value.phaseText) || !isShortText(value.roundText)) return null;
  if (!isCount(value.round) || !isCount(value.totalRounds) || value.totalRounds < 1) return null;
  if (typeof value.primary !== 'string' || !PRIMARIES.has(value.primary)) return null;
  if (typeof value.canReset !== 'boolean') return null;
  const state: RemoteState = {
    v: wireVersion(value),
    type: 'state',
    seq: value.seq,
    phase: value.phase,
    running: value.running,
    paused: value.paused,
    timeText: value.timeText,
    phaseText: value.phaseText,
    roundText: value.roundText,
    round: value.round,
    totalRounds: value.totalRounds,
    primary: value.primary as RemotePrimary,
    canReset: value.canReset,
  };
  // Optional phone fields. A bad optional field is dropped, not fatal, so the
  // clock still shows if one extra is malformed.
  if (typeof value.color === 'string' && COLOR.test(value.color)) state.color = value.color;
  if (isShortText(value.label)) state.label = value.label;
  if (typeof value.active === 'boolean') state.active = value.active;
  if (typeof value.canSeek === 'boolean') state.canSeek = value.canSeek;
  if (typeof value.canStep === 'boolean') state.canStep = value.canStep;
  if (typeof value.lan === 'string' && LAN.test(value.lan)) state.lan = value.lan;
  if (typeof value.canCount === 'boolean') state.canCount = value.canCount;
  if (isCount(value.counted)) state.counted = value.counted;
  if (isCount(value.reps) && value.reps <= REMOTE_MAX_REPS) state.reps = value.reps;
  if (isShortText(value.countText)) state.countText = value.countText;
  if (isElapsed(value.elapsedMs)) state.elapsedMs = value.elapsedMs;
  if (isBeatTime(value.wall)) state.wall = value.wall;
  if (isCommandId(value.echo)) state.echo = value.echo;
  if (value.sync === true) state.sync = true;
  if (isShortText(value.tvName, 40)) state.tvName = value.tvName;
  const cap = readCapabilities(value.cap);
  if (cap) state.cap = cap;
  return state;
}

function decodeEvent(value: Record<string, unknown>): RemoteEvent | null {
  if (!isCount(value.seq) || typeof value.name !== 'string' || !EVENTS.has(value.name)) return null;
  if (!isPhase(value.phase) || !isCount(value.round) || !isCount(value.totalRounds)) return null;
  return {
    v: wireVersion(value),
    type: 'event',
    seq: value.seq,
    name: value.name as RemoteEventName,
    phase: value.phase,
    round: value.round,
    totalRounds: value.totalRounds,
  };
}

function attachAt(command: RemoteCommand, value: Record<string, unknown>): RemoteCommand {
  if (isBeatTime(value.at)) command.at = value.at;
  return command;
}

/** TV remote keys. They are never commands, so they get no acknowledgement. */
const NOT_COMMANDS = new Set(['back', 'menu', 'exit']);
const COMMAND_TOKEN = /^[A-Za-z][A-Za-z0-9]{0,31}$/;

function decodeCommand(value: Record<string, unknown>): RemoteCommand | null {
  if (!isCommandId(value.id) || typeof value.name !== 'string') return null;
  const version = wireVersion(value);
  if (!isCommandName(value.name)) {
    if (NOT_COMMANDS.has(value.name) || !COMMAND_TOKEN.test(value.name)) return null;
    return { v: version, type: 'command', id: value.id, name: 'unknown', unknown: value.name };
  }
  if (value.name === 'preset') {
    if (!isPresetId(value.presetId)) return null;
    return attachAt({ v: version, type: 'command', id: value.id, name: 'preset', presetId: value.presetId }, value);
  }
  if (value.name === 'setReps') {
    if (!isCount(value.reps) || value.reps > REMOTE_MAX_REPS) return null;
    return attachAt({ v: version, type: 'command', id: value.id, name: 'setReps', reps: value.reps }, value);
  }
  if (value.name === 'adopt') {
    if (!isElapsed(value.elapsedMs) || typeof value.running !== 'boolean' || typeof value.paused !== 'boolean') return null;
    if (!isBeatTime(value.at)) return null;
    return {
      v: version,
      type: 'command',
      id: value.id,
      name: 'adopt',
      elapsedMs: value.elapsedMs,
      running: value.running,
      paused: value.paused,
      at: value.at,
    };
  }
  if (value.name === 'setBrand') {
    if (typeof value.gymName !== 'string') return null;
    const gymName = value.gymName.trim().slice(0, 48);
    if (!gymName) return null;
    return { v: version, type: 'command', id: value.id, name: 'setBrand', gymName };
  }
  if (value.name === 'logoBegin') {
    if (typeof value.transfer !== 'string' || !/^[A-Za-z0-9]{8,32}$/.test(value.transfer)) return null;
    if (typeof value.chunks !== 'number' || !Number.isInteger(value.chunks) || value.chunks < 1 || value.chunks > 600) return null;
    if (typeof value.bytes !== 'number' || !Number.isInteger(value.bytes) || value.bytes < 24 || value.bytes > 900_000) return null;
    if (value.mime !== 'jpeg' && value.mime !== 'png') return null;
    return {
      v: version,
      type: 'command',
      id: value.id,
      name: 'logoBegin',
      transfer: value.transfer,
      chunks: value.chunks,
      bytes: value.bytes,
      mime: value.mime,
    };
  }
  if (value.name === 'logoChunk') {
    if (typeof value.transfer !== 'string' || !/^[A-Za-z0-9]{8,32}$/.test(value.transfer)) return null;
    if (typeof value.index !== 'number' || !Number.isInteger(value.index) || value.index < 0 || value.index > 599) return null;
    if (typeof value.data !== 'string' || value.data.length < 1 || value.data.length > 1808) return null;
    if (!/^[A-Za-z0-9+/=]+$/.test(value.data)) return null;
    return { v: version, type: 'command', id: value.id, name: 'logoChunk', transfer: value.transfer, index: value.index, data: value.data };
  }
  if (value.name === 'logoEnd') {
    if (typeof value.transfer !== 'string' || !/^[A-Za-z0-9]{8,32}$/.test(value.transfer)) return null;
    return { v: version, type: 'command', id: value.id, name: 'logoEnd', transfer: value.transfer };
  }
  return attachAt({ v: version, type: 'command', id: value.id, name: value.name }, value);
}

function decodeAck(value: Record<string, unknown>): RemoteAck | null {
  const action = value.action === 'ignore' ? 'ignore' : isCommandName(value.action) ? value.action : null;
  if (!isCommandId(value.id) || typeof value.ok !== 'boolean' || action === null) return null;
  return { v: wireVersion(value), type: 'ack', id: value.id, ok: value.ok, action };
}

function decodeNotice(value: Record<string, unknown>): RemoteNotice | null {
  if (value.code !== 'update') return null;
  if (value.device !== 'tv' && value.device !== 'phone' && value.device !== 'watch') return null;
  return { v: wireVersion(value), type: 'notice', code: 'update', device: value.device };
}

function isBeatTime(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value > 0 && value <= 10_000_000_000_000;
}

/** Workout time, not a wall clock. A day is enough for one gym session. */
function isElapsed(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 24 * 60 * 60 * 1000;
}

function decodePing(value: Record<string, unknown>): RemotePing | null {
  if (!isCommandId(value.id) || !isBeatTime(value.t)) return null;
  return { v: wireVersion(value), type: 'ping', id: value.id, t: value.t };
}

function decodePong(value: Record<string, unknown>): RemotePong | null {
  if (!isCommandId(value.id) || !isBeatTime(value.echo) || !isBeatTime(value.recv) || !isBeatTime(value.t)) return null;
  return { v: wireVersion(value), type: 'pong', id: value.id, echo: value.echo, recv: value.recv, t: value.t };
}

function decodeBeat(value: Record<string, unknown>): RemoteBeat | null {
  if (!isBeatTime(value.t)) return null;
  if (!isCount(value.bpm) || value.bpm > 220) return null;
  return { v: wireVersion(value), type: 'beat', t: value.t, bpm: value.bpm };
}

function decodePresets(value: Record<string, unknown>): RemotePresets | null {
  if (!isCount(value.seq) || !Array.isArray(value.items)) return null;
  if (value.items.length > REMOTE_PRESET_LIMIT) return null;
  const items: RemotePresetItem[] = [];
  for (const item of value.items) {
    if (!isRecord(item) || !isPresetId(item.id) || !isShortText(item.name, 40)) return null;
    const detail = typeof item.detail === 'string' && item.detail.length <= 60 ? item.detail : '';
    items.push({ id: item.id, name: item.name, detail });
  }
  return { v: wireVersion(value), type: 'presets', seq: value.seq, items };
}

/**
 * Build a presets line that fits one frame. Names and details are clipped,
 * and items are dropped from the end until the line is under the byte limit.
 */
export function presetsMessage(seq: number, items: readonly RemotePresetItem[]): RemotePresets {
  const clipped = items
    .filter((item) => isPresetId(item.id) && item.name.trim().length > 0)
    .slice(0, REMOTE_PRESET_LIMIT)
    .map((item) => ({
      id: item.id,
      name: item.name.trim().slice(0, 40),
      detail: item.detail.trim().slice(0, 60),
    }));
  const message: RemotePresets = { v: 1, type: 'presets', seq, items: clipped };
  while (message.items.length > 0 && utf8Size(JSON.stringify(message)) > REMOTE_MAX_BYTES) {
    message.items = message.items.slice(0, -1);
  }
  return message;
}

/** Split a byte stream into complete lines. The tail stays buffered. */
export function takeFrames(buffer: string): { lines: string[]; rest: string } {
  const parts = buffer.split('\n');
  const rest = parts.pop() ?? '';
  return { lines: parts.filter((line) => line.length > 0), rest };
}
