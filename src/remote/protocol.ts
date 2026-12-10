/**
 * Version 1 of the remote-control link between a TV and a controller.
 * The controller is an Apple Watch or a phone. The TV is always the clock.
 *
 * One JSON object per line. The same lines travel over the Apple TV 4K watch
 * link, the local-network socket, and inside signed relay envelopes.
 *
 * The version stays 1. A phone that drives several TVs adds optional fields
 * (`at` on a command, `elapsedMs` / `wall` / `sync` on state, and the `ping`,
 * `pong`, and `adopt` messages). An older TV ignores fields and message types
 * it does not know and still runs start, pause, resume, and reset when it is
 * the only TV. The watch only knows `state`, `event`, `ack`, and the four
 * watch commands. Swift mirrors that subset in
 * modules/americana-watch-link/ios/WatchWire.swift.
 */

export const REMOTE_PROTOCOL_VERSION = 1;
export const REMOTE_SERVICE_NAME = 'Americana-Timer';
export const REMOTE_MAX_BYTES = 4096;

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
  v: 1;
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
}

export interface RemoteEvent {
  v: 1;
  type: 'event';
  seq: number;
  name: RemoteEventName;
  phase: RemotePhase;
  round: number;
  totalRounds: number;
}

export interface RemoteCommand {
  v: 1;
  type: 'command';
  id: string;
  name: RemoteCommandName;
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
}

export type RemoteAckAction = RemoteCommandName | 'ignore';

export interface RemoteAck {
  v: 1;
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
  v: 1;
  type: 'presets';
  seq: number;
  items: RemotePresetItem[];
}

/** Either side is unpairing. The other side forgets the pairing. */
export interface RemoteBye {
  v: 1;
  type: 'bye';
}

/**
 * A phone telling the TV that a beat happened.
 * `t` is the phone's clock in milliseconds. `bpm` is the tempo it estimated.
 * This is timing only. Audio is never put on the link. The watch ignores it.
 */
export interface RemoteBeat {
  v: 1;
  type: 'beat';
  t: number;
  bpm: number;
}

/** Phone → TV. `t` is the phone clock. The TV answers with `pong`. An older TV ignores this. */
export interface RemotePing {
  v: 1;
  type: 'ping';
  id: string;
  t: number;
}

/** TV → phone. `echo` is the ping's `t`. `recv` and `t` are the TV clock. */
export interface RemotePong {
  v: 1;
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
  | RemotePong;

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

export function decodeMessage(line: string): RemoteMessage | null {
  const text = line.endsWith('\n') ? line.slice(0, -1) : line;
  if (text.length === 0) return null;
  if (utf8Size(text) > REMOTE_MAX_BYTES) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isRecord(parsed)) return null;
  if (parsed.v !== REMOTE_PROTOCOL_VERSION) return null;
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
      return { v: 1, type: 'bye' };
    case 'beat':
      return decodeBeat(parsed);
    case 'ping':
      return decodePing(parsed);
    case 'pong':
      return decodePong(parsed);
    default:
      return null;
  }
}

function decodeState(value: Record<string, unknown>): RemoteState | null {
  if (!isCount(value.seq) || !isPhase(value.phase)) return null;
  if (typeof value.running !== 'boolean' || typeof value.paused !== 'boolean') return null;
  if (!isShortText(value.timeText) || !isShortText(value.phaseText) || !isShortText(value.roundText)) return null;
  if (!isCount(value.round) || !isCount(value.totalRounds) || value.totalRounds < 1) return null;
  if (typeof value.primary !== 'string' || !PRIMARIES.has(value.primary)) return null;
  if (typeof value.canReset !== 'boolean') return null;
  const state: RemoteState = {
    v: 1,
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
  return state;
}

function decodeEvent(value: Record<string, unknown>): RemoteEvent | null {
  if (!isCount(value.seq) || typeof value.name !== 'string' || !EVENTS.has(value.name)) return null;
  if (!isPhase(value.phase) || !isCount(value.round) || !isCount(value.totalRounds)) return null;
  return {
    v: 1,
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

function decodeCommand(value: Record<string, unknown>): RemoteCommand | null {
  if (!isCommandId(value.id) || !isCommandName(value.name)) return null;
  if (value.name === 'preset') {
    if (!isPresetId(value.presetId)) return null;
    return attachAt({ v: 1, type: 'command', id: value.id, name: 'preset', presetId: value.presetId }, value);
  }
  if (value.name === 'setReps') {
    if (!isCount(value.reps) || value.reps > REMOTE_MAX_REPS) return null;
    return attachAt({ v: 1, type: 'command', id: value.id, name: 'setReps', reps: value.reps }, value);
  }
  if (value.name === 'adopt') {
    if (!isElapsed(value.elapsedMs) || typeof value.running !== 'boolean' || typeof value.paused !== 'boolean') return null;
    if (!isBeatTime(value.at)) return null;
    return {
      v: 1,
      type: 'command',
      id: value.id,
      name: 'adopt',
      elapsedMs: value.elapsedMs,
      running: value.running,
      paused: value.paused,
      at: value.at,
    };
  }
  return attachAt({ v: 1, type: 'command', id: value.id, name: value.name }, value);
}

function decodeAck(value: Record<string, unknown>): RemoteAck | null {
  const action = value.action === 'ignore' ? 'ignore' : isCommandName(value.action) ? value.action : null;
  if (!isCommandId(value.id) || typeof value.ok !== 'boolean' || action === null) return null;
  return { v: 1, type: 'ack', id: value.id, ok: value.ok, action };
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
  return { v: 1, type: 'ping', id: value.id, t: value.t };
}

function decodePong(value: Record<string, unknown>): RemotePong | null {
  if (!isCommandId(value.id) || !isBeatTime(value.echo) || !isBeatTime(value.recv) || !isBeatTime(value.t)) return null;
  return { v: 1, type: 'pong', id: value.id, echo: value.echo, recv: value.recv, t: value.t };
}

function decodeBeat(value: Record<string, unknown>): RemoteBeat | null {
  if (!isBeatTime(value.t)) return null;
  if (!isCount(value.bpm) || value.bpm > 220) return null;
  return { v: 1, type: 'beat', t: value.t, bpm: value.bpm };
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
  return { v: 1, type: 'presets', seq: value.seq, items };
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
