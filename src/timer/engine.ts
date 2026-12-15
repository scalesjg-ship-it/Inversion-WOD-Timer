import { COUNTDOWN_MAX_SECONDS, FINAL_BEEP_SECONDS, sanitizeWarningMarks } from './countdown';
import { formatSeconds } from './format';
import type {
  Cue,
  CueScheduleOptions,
  EngineState,
  PartMode,
  Segment,
  SoundName,
  TimedCue,
  TimerConfig,
  TimerSnapshot,
  VoiceCount,
  WorkoutPart,
} from './types';

export type { Cue, CueScheduleOptions, EngineState, Segment, SoundName, TimedCue, TimerConfig, TimerSnapshot };
export type { PartMode, Phase, TimerMode, WorkoutPart } from './types';

const MAX_ROUNDS = 99;
const MAX_LEAD_IN_SECONDS = 600;

/** Parts in one workout. */
export const MAX_PARTS = 10;
/** Rest between two parts. */
export const MAX_PART_REST_SECONDS = 60 * 60;
/**
 * A For Time part needs a cap unless it is the last part, or the parts after
 * it could never start. Finish still ends it early.
 */
export const DEFAULT_PART_CAP_SECONDS = 20 * 60;
export const PART_NAME_MAX = 40;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function safeInt(value: number, fallback: number): number {
  if (!Number.isFinite(value)) return fallback;
  return Math.round(value);
}

/** A plain name for a part when nobody typed one. */
export function defaultPartName(config: TimerConfig): string {
  const length = formatSeconds(config.workSeconds);
  switch (config.mode) {
    case 'forTime':
      return config.workSeconds > 0 ? `For Time, cap ${length}` : 'For Time';
    case 'amrap':
      return `AMRAP ${length}`;
    case 'emom':
      return `EMOM ${config.rounds} × ${length}`;
    case 'intervals':
      return `${config.rounds} × ${length} on / ${formatSeconds(config.restSeconds)} off`;
    case 'countdown':
      return `Countdown ${length}`;
    case 'multi':
      return 'Workout';
    default: {
      const exhaustive: never = config.mode;
      return exhaustive;
    }
  }
}

export function cleanPartName(value: unknown): string {
  if (typeof value !== 'string') return '';
  return value.replace(/\s+/g, ' ').trim().slice(0, PART_NAME_MAX);
}

function isPartMode(mode: unknown): mode is PartMode {
  return mode === 'forTime' || mode === 'amrap' || mode === 'emom' || mode === 'intervals' || mode === 'countdown';
}

/**
 * Parts are single-mode configs with no lead-in of their own. The last part
 * never has a rest after it, and a For Time part before the last gets a cap.
 */
function normalizeParts(input: readonly WorkoutPart[] | undefined): WorkoutPart[] {
  const raw = (input ?? [])
    .filter((part) => part && typeof part === 'object' && part.config && isPartMode(part.config.mode))
    .slice(0, MAX_PARTS);
  const parts = raw.map((part, index) => {
    const last = index === raw.length - 1;
    let config = normalizeConfig({ ...part.config, leadInSeconds: 0, parts: undefined });
    if (config.mode === 'forTime' && config.workSeconds <= 0 && !last) {
      config = { ...config, workSeconds: DEFAULT_PART_CAP_SECONDS };
    }
    return {
      name: cleanPartName(part.name) || defaultPartName(config),
      config,
      restAfterSeconds: last ? 0 : clamp(safeInt(part.restAfterSeconds, 0), 0, MAX_PART_REST_SECONDS),
    };
  });
  if (parts.length === 0) {
    const config = normalizeConfig({ mode: 'amrap', leadInSeconds: 0, workSeconds: 12 * 60, restSeconds: 0, rounds: 1, warningSeconds: 0 });
    parts.push({ name: defaultPartName(config), config, restAfterSeconds: 0 });
  }
  return parts;
}

export function normalizeConfig(input: TimerConfig): TimerConfig {
  const leadInSeconds = clamp(safeInt(input.leadInSeconds, 0), 0, MAX_LEAD_IN_SECONDS);
  const rounds = clamp(safeInt(input.rounds, 1), 1, MAX_ROUNDS);

  if (input.mode === 'multi') {
    return {
      mode: 'multi',
      leadInSeconds,
      workSeconds: 0,
      restSeconds: 0,
      rounds: 1,
      warningSeconds: 0,
      warningMarksSeconds: [],
      parts: normalizeParts(input.parts),
    };
  }

  if (input.mode === 'forTime') {
    return {
      mode: 'forTime',
      leadInSeconds,
      workSeconds: Math.max(0, safeInt(input.workSeconds, 0)),
      restSeconds: 0,
      rounds: 1,
      warningSeconds: 0,
      warningMarksSeconds: [],
    };
  }

  if (input.mode === 'countdown') {
    const workSeconds = Math.min(COUNTDOWN_MAX_SECONDS, Math.max(1, safeInt(input.workSeconds, 60)));
    return {
      mode: 'countdown',
      leadInSeconds,
      workSeconds,
      restSeconds: 0,
      rounds: 1,
      warningSeconds: 0,
      warningMarksSeconds: sanitizeWarningMarks(input.warningMarksSeconds, workSeconds),
    };
  }

  const workSeconds = Math.max(1, safeInt(input.workSeconds, 1));
  const restSeconds =
    input.mode === 'amrap' || input.mode === 'emom' ? 0 : Math.max(0, safeInt(input.restSeconds, 0));
  let warningSeconds = Math.max(0, safeInt(input.warningSeconds, 0));
  if (warningSeconds >= workSeconds) warningSeconds = 0;

  return {
    mode: input.mode,
    leadInSeconds,
    workSeconds,
    restSeconds,
    rounds: input.mode === 'amrap' ? 1 : rounds,
    warningSeconds,
    warningMarksSeconds: [],
  };
}

export function buildSegments(config: TimerConfig): Segment[] {
  const segments: Segment[] = [];
  if (config.leadInSeconds > 0) {
    segments.push({
      phase: 'leadIn',
      durationMs: config.leadInSeconds * 1000,
      round: 0,
    });
  }

  if (config.mode === 'multi') {
    // One lead-in for the whole workout, then each part's own segments, then
    // the rest between parts. Nothing follows the last part.
    const parts = config.parts ?? [];
    parts.forEach((part, index) => {
      for (const segment of buildSegments({ ...part.config, leadInSeconds: 0 })) {
        segments.push({ ...segment, part: index });
      }
      if (index < parts.length - 1 && part.restAfterSeconds > 0) {
        segments.push({ phase: 'rest', durationMs: part.restAfterSeconds * 1000, round: 0, part: index, between: true });
      }
    });
    return segments;
  }

  if (config.mode === 'forTime' && config.workSeconds <= 0) {
    segments.push({ phase: 'work', durationMs: Number.POSITIVE_INFINITY, round: 1 });
    return segments;
  }

  const workMs = config.workSeconds * 1000;
  const restMs = config.restSeconds * 1000;
  const warningOffsetMs =
    config.warningSeconds > 0 ? (config.workSeconds - config.warningSeconds) * 1000 : undefined;
  const extraCues = (config.warningMarksSeconds ?? []).flatMap((mark) => {
    if (mark <= 0 || mark >= config.workSeconds) return [];
    return [
      {
        offsetMs: (config.workSeconds - mark) * 1000,
        kind: mark <= 3 ? ('tick' as const) : ('warning' as const),
        remainingMs: mark * 1000,
      },
    ];
  });

  for (let round = 1; round <= config.rounds; round += 1) {
    segments.push({
      phase: 'work',
      durationMs: workMs,
      round,
      warningOffsetMs,
      extraCues: extraCues.length > 0 ? extraCues : undefined,
    });
    if (round < config.rounds && restMs > 0) {
      segments.push({ phase: 'rest', durationMs: restMs, round });
    }
  }
  return segments;
}

export function createInitial(input: TimerConfig): EngineState {
  const config = normalizeConfig(input);
  return {
    config,
    segments: buildSegments(config),
    status: 'idle',
    elapsedBeforeRunMs: 0,
    runStartedAtMs: null,
    completedElapsedMs: null,
  };
}

export function totalDurationMs(segments: Segment[]): number {
  let total = 0;
  for (const segment of segments) {
    if (!Number.isFinite(segment.durationMs)) return Number.POSITIVE_INFINITY;
    total += segment.durationMs;
  }
  return total;
}

export function elapsedMs(state: EngineState, nowMs: number): number {
  if (state.status === 'idle') return 0;
  if (state.status === 'paused' || state.status === 'finished') {
    return state.completedElapsedMs ?? state.elapsedBeforeRunMs;
  }
  const started = state.runStartedAtMs ?? nowMs;
  return state.elapsedBeforeRunMs + Math.max(0, nowMs - started);
}

function isFinalCount(remainingMs: number): boolean {
  return FINAL_BEEP_SECONDS.some((seconds) => seconds * 1000 === remainingMs);
}

/**
 * Speak a count only when the segment is longer than that many seconds.
 * The opening instant belongs to the horn that started the segment, so a
 * 3 second rest says "two" and "one" and a 2 second rest says "one".
 */
function appendVoiceCounts(cues: TimedCue[], cursor: number, durationMs: number): void {
  if (!Number.isFinite(durationMs)) return;
  for (const seconds of FINAL_BEEP_SECONDS) {
    const remainingMs = seconds * 1000;
    if (remainingMs >= durationMs) continue;
    const atElapsedMs = cursor + durationMs - remainingMs;
    if (atElapsedMs <= cursor) continue;
    cues.push({ atElapsedMs, cue: { type: 'voice', count: seconds } });
  }
}

const cueTimelineCache = new WeakMap<EngineState['segments'], Map<string, TimedCue[]>>();

function cueTimelineKey(state: EngineState, options?: CueScheduleOptions): string {
  const voice = options?.voiceCountdown === true ? '1' : '0';
  const names = (state.config.parts ?? []).map((part) => part.name).join('\n');
  return `${voice}\n${names}`;
}

/** Cues for this workout. The same segments and voice option reuse one list. */
export function cueTimeline(state: EngineState, options?: CueScheduleOptions): TimedCue[] {
  const key = cueTimelineKey(state, options);
  let bucket = cueTimelineCache.get(state.segments);
  const cached = bucket?.get(key);
  if (cached) return cached;
  const cues = buildCueTimeline(state, options);
  if (!bucket) {
    bucket = new Map();
    cueTimelineCache.set(state.segments, bucket);
  }
  bucket.set(key, cues);
  return cues;
}

function buildCueTimeline(state: EngineState, options?: CueScheduleOptions): TimedCue[] {
  const cues: TimedCue[] = [];
  const voice = options?.voiceCountdown === true;
  let cursor = 0;

  let announcedPart = 0;
  for (const segment of state.segments) {
    cues.push({
      atElapsedMs: cursor,
      cue: { type: 'phase', phase: segment.phase, round: segment.round },
    });

    // A new part (the second onward) is announced on its own, apart from a round change.
    if (segment.part != null && !segment.between && segment.part > announcedPart) {
      announcedPart = segment.part;
      const name = state.config.parts?.[segment.part]?.name ?? `Part ${segment.part + 1}`;
      cues.push({ atElapsedMs: cursor, cue: { type: 'part', part: segment.part, name } });
    }

    if (segment.phase === 'leadIn' && !voice) {
      for (const remainingMs of [3000, 2000, 1000]) {
        if (remainingMs >= segment.durationMs) continue;
        const atElapsedMs = cursor + segment.durationMs - remainingMs;
        if (atElapsedMs > cursor) {
          cues.push({ atElapsedMs, cue: { type: 'tick', remainingMs } });
        }
      }
    }

    if (voice) appendVoiceCounts(cues, cursor, segment.durationMs);

    if (segment.warningOffsetMs != null && Number.isFinite(segment.durationMs)) {
      cues.push({
        atElapsedMs: cursor + segment.warningOffsetMs,
        cue: { type: 'warning', round: segment.round },
      });
    }

    for (const extra of segment.extraCues ?? []) {
      if (voice && extra.kind === 'tick' && isFinalCount(extra.remainingMs)) continue;
      const atElapsedMs = cursor + extra.offsetMs;
      if (extra.kind === 'tick') {
        cues.push({ atElapsedMs, cue: { type: 'tick', remainingMs: extra.remainingMs } });
      } else {
        cues.push({ atElapsedMs, cue: { type: 'warning', round: segment.round } });
      }
    }

    if (segment.phase === 'work' && Number.isFinite(segment.durationMs)) {
      cues.push({
        atElapsedMs: cursor + segment.durationMs,
        cue: { type: 'roundEnd', round: segment.round },
      });
    }

    if (!Number.isFinite(segment.durationMs)) break;
    cursor += segment.durationMs;
  }

  const total = totalDurationMs(state.segments);
  if (Number.isFinite(total)) {
    cues.push({ atElapsedMs: total, cue: { type: 'finished' } });
  }

  return cues;
}

/** Cues with timestamps in (fromExclusiveMs, toInclusiveMs]. */
export function cuesBetween(
  state: EngineState,
  fromExclusiveMs: number,
  toInclusiveMs: number,
  options?: CueScheduleOptions,
): Cue[] {
  if (!(toInclusiveMs > fromExclusiveMs)) return [];
  const cues: Cue[] = [];
  for (const timed of cueTimeline(state, options)) {
    if (timed.atElapsedMs > fromExclusiveMs && timed.atElapsedMs <= toInclusiveMs) {
      cues.push(timed.cue);
    }
  }
  return cues;
}

function finishedDisplayMs(config: TimerConfig): number {
  if (config.mode === 'forTime') return Math.max(0, config.workSeconds) * 1000;
  return 0;
}

function warningIsActive(segment: Segment, elapsedInPhaseMs: number, remainingInPhaseMs: number): boolean {
  if (segment.phase !== 'work') return false;
  if (segment.warningOffsetMs != null && elapsedInPhaseMs >= segment.warningOffsetMs) return true;
  const cues = segment.extraCues ?? [];
  if (cues.length === 0 || !Number.isFinite(remainingInPhaseMs)) return false;
  const atLeastTen = cues.filter((cue) => cue.remainingMs >= 10_000);
  const windowMs = atLeastTen.length > 0
    ? Math.min(...atLeastTen.map((cue) => cue.remainingMs))
    : Math.max(...cues.map((cue) => cue.remainingMs));
  return remainingInPhaseMs <= windowMs && remainingInPhaseMs > 0;
}

/**
 * The config that drives a segment. For a multi-part workout that is the
 * segment's part; the workout lead-in belongs to the first part. A
 * single-mode timer is its own config.
 */
export function configForPart(config: TimerConfig, part: number | undefined): TimerConfig {
  if (config.mode !== 'multi') return config;
  const parts = config.parts ?? [];
  return parts[Math.min(Math.max(part ?? 0, 0), Math.max(parts.length - 1, 0))]?.config ?? config;
}

/** Multi-part fields for a snapshot. A single-mode snapshot gets none, so it keeps exactly today's shape. */
function partFields(config: TimerConfig, part: number, betweenParts: boolean): Partial<TimerSnapshot> {
  if (config.mode !== 'multi') return {};
  const parts = config.parts ?? [];
  const index = Math.min(Math.max(part, 0), Math.max(parts.length - 1, 0));
  return {
    part: index,
    totalParts: parts.length,
    partName: parts[index]?.name ?? '',
    nextPartName: parts[index + 1]?.name ?? null,
    betweenParts,
  };
}

function lastPartIndex(config: TimerConfig): number {
  return config.mode === 'multi' ? Math.max(0, (config.parts?.length ?? 1) - 1) : 0;
}

export function snapshotFromElapsed(state: EngineState, elapsed: number): TimerSnapshot {
  const total = totalDurationMs(state.segments);
  const finishedConfig = configForPart(state.config, lastPartIndex(state.config));
  const finished = (): TimerSnapshot => ({
    totalRounds: finishedConfig.rounds,
    running: false,
    paused: false,
    phase: 'finished',
    round: finishedConfig.rounds,
    displayMs: finishedDisplayMs(finishedConfig),
    remainingInPhaseMs: 0,
    elapsedInPhaseMs: 0,
    warningActive: false,
    totalElapsedMs: Number.isFinite(total) ? total : elapsed,
    segmentIndex: state.segments.length,
    ...partFields(state.config, lastPartIndex(state.config), false),
  });

  if (elapsed >= total) return finished();

  let cursor = 0;
  for (let index = 0; index < state.segments.length; index += 1) {
    const segment = state.segments[index];
    if (!segment) continue;
    const end = cursor + segment.durationMs;
    if (elapsed < end || !Number.isFinite(segment.durationMs)) {
      const segmentConfig = configForPart(state.config, segment.part);
      const elapsedInPhaseMs = Math.max(0, elapsed - cursor);
      const remainingInPhaseMs = Number.isFinite(segment.durationMs)
        ? Math.max(0, segment.durationMs - elapsedInPhaseMs)
        : Number.POSITIVE_INFINITY;
      const countUp = segmentConfig.mode === 'forTime' && segment.phase === 'work';
      const warningActive = warningIsActive(segment, elapsedInPhaseMs, remainingInPhaseMs);
      return {
        totalRounds: segmentConfig.rounds,
        running: false,
        paused: false,
        phase: segment.phase,
        round: segment.round,
        displayMs: countUp ? elapsedInPhaseMs : remainingInPhaseMs,
        remainingInPhaseMs,
        elapsedInPhaseMs,
        warningActive,
        totalElapsedMs: elapsed,
        segmentIndex: index,
        ...partFields(state.config, segment.part ?? 0, segment.between === true),
      };
    }
    cursor = end;
  }

  return finished();
}

function idleSnapshot(state: EngineState): TimerSnapshot {
  const first = configForPart(state.config, 0);
  const previewMs = first.mode === 'forTime' ? 0 : first.workSeconds * 1000;
  return {
    phase: 'idle',
    round: 0,
    totalRounds: first.rounds,
    displayMs: previewMs,
    remainingInPhaseMs: previewMs,
    elapsedInPhaseMs: 0,
    warningActive: false,
    running: false,
    paused: false,
    totalElapsedMs: 0,
    segmentIndex: -1,
    ...partFields(state.config, 0, false),
  };
}

export function project(state: EngineState, nowMs: number): TimerSnapshot {
  if (state.status === 'idle') return idleSnapshot(state);

  if (state.status === 'finished') {
    const total = totalDurationMs(state.segments);
    const elapsed =
      state.completedElapsedMs ?? (Number.isFinite(total) ? total : state.elapsedBeforeRunMs);
    const snap = snapshotFromElapsed(state, elapsed);
    return { ...snap, phase: 'finished', running: false, paused: false, warningActive: false };
  }

  const elapsed = elapsedMs(state, nowMs);
  const snap = snapshotFromElapsed(state, elapsed);
  if (state.status === 'paused') {
    return { ...snap, running: false, paused: snap.phase !== 'finished' };
  }
  if (snap.phase === 'finished') {
    return { ...snap, running: false, paused: false };
  }
  return { ...snap, running: true, paused: false };
}

function markFinished(state: EngineState, elapsed: number, manual: boolean): EngineState {
  const total = totalDurationMs(state.segments);
  const clamped = Math.min(elapsed, Number.isFinite(total) ? total : elapsed);
  return {
    ...state,
    status: 'finished',
    elapsedBeforeRunMs: clamped,
    completedElapsedMs: manual ? clamped : null,
    runStartedAtMs: null,
  };
}

export function start(state: EngineState, nowMs: number): EngineState {
  if (state.status === 'running') return state;
  const base = state.status === 'finished' ? createInitial(state.config) : state;
  return {
    ...base,
    status: 'running',
    runStartedAtMs: nowMs,
    completedElapsedMs: null,
  };
}

export function pause(state: EngineState, nowMs: number): EngineState {
  if (state.status !== 'running') return state;
  const elapsed = elapsedMs(state, nowMs);
  const total = totalDurationMs(state.segments);
  if (Number.isFinite(total) && elapsed >= total) return markFinished(state, total, false);
  return {
    ...state,
    status: 'paused',
    elapsedBeforeRunMs: elapsed,
    runStartedAtMs: null,
  };
}

/**
 * Multi-part: when the clock is in the work of a For Time part that is not
 * the last part, the timer time where that part's work ends. Null otherwise.
 */
export function partFinishTarget(state: EngineState, elapsed: number): number | null {
  if (state.config.mode !== 'multi') return null;
  const last = lastPartIndex(state.config);
  let cursor = 0;
  for (const segment of state.segments) {
    const end = cursor + segment.durationMs;
    if (elapsed < end) {
      if (segment.phase !== 'work' || segment.part == null || segment.part >= last) return null;
      if (configForPart(state.config, segment.part).mode !== 'forTime') return null;
      return Number.isFinite(end) ? end : null;
    }
    if (!Number.isFinite(segment.durationMs)) return null;
    cursor = end;
  }
  return null;
}

/**
 * Finish. On a single-mode timer (and the last part of a workout) it records
 * the result and stops. In a For Time part before the last, the athlete is
 * done early: the clock moves on to whatever follows that part and keeps the
 * state it was in (running or paused).
 */
export function complete(state: EngineState, nowMs: number): EngineState {
  if (state.status !== 'running' && state.status !== 'paused') return state;
  const elapsed = state.status === 'paused' ? state.elapsedBeforeRunMs : elapsedMs(state, nowMs);
  const next = partFinishTarget(state, elapsed);
  if (next != null) return jumpToElapsed(state, next, nowMs);
  return markFinished(state, elapsed, true);
}

export function reset(state: EngineState): EngineState {
  return createInitial(state.config);
}

/**
 * Put this TV on a shared session. `elapsedMs` is the workout time at `wall`,
 * and a running clock keeps running from that instant. Used when a phone
 * reconnects a TV that missed the original start.
 */
export function adoptClock(state: EngineState, elapsedMs: number, running: boolean, wall: number): EngineState {
  if (!running && elapsedMs <= 0) return reset(state);
  const base = state.status === 'idle' ? createInitial(state.config) : state;
  return jumpToElapsed(
    {
      ...base,
      status: running ? 'running' : 'paused',
      runStartedAtMs: running ? wall : null,
      completedElapsedMs: null,
    },
    Math.max(0, elapsedMs),
    wall,
  );
}

function workSegmentStarts(state: EngineState): { at: number; part: number | undefined }[] {
  const starts: { at: number; part: number | undefined }[] = [];
  let cursor = 0;
  for (const segment of state.segments) {
    if (segment.phase === 'work') starts.push({ at: cursor, part: segment.part });
    if (!Number.isFinite(segment.durationMs)) break;
    cursor += segment.durationMs;
  }
  return starts;
}

/** Move the clock to an absolute timer time. A running clock keeps running. */
export function jumpToElapsed(state: EngineState, elapsed: number, nowMs: number): EngineState {
  if (state.status === 'idle') return state;
  const total = totalDurationMs(state.segments);
  const clamped = Math.max(0, Number.isFinite(total) ? Math.min(elapsed, total) : elapsed);
  if (Number.isFinite(total) && clamped >= total) return markFinished(state, total, false);
  const running = state.status === 'running';
  return {
    ...state,
    status: running ? 'running' : 'paused',
    elapsedBeforeRunMs: clamped,
    runStartedAtMs: running ? nowMs : null,
    completedElapsedMs: null,
  };
}

export function seekBy(state: EngineState, deltaMs: number, nowMs: number): EngineState {
  if (state.status === 'idle') return state;
  const elapsed = state.status === 'finished'
    ? (state.completedElapsedMs ?? state.elapsedBeforeRunMs)
    : elapsedMs(state, nowMs);
  return jumpToElapsed(state, elapsed + deltaMs, nowMs);
}

export function stepRound(state: EngineState, direction: -1 | 1, nowMs: number): EngineState {
  if (state.status === 'idle') return state;
  const starts = workSegmentStarts(state);
  if (starts.length === 0) return state;
  const elapsed = state.status === 'finished'
    ? (state.completedElapsedMs ?? state.elapsedBeforeRunMs)
    : elapsedMs(state, nowMs);
  let index = 0;
  for (let i = 0; i < starts.length; i += 1) {
    const at = starts[i]?.at;
    if (at != null && at <= elapsed + 40) index = i;
  }
  // Left/Right on a TV and previous/next round on the phone remote share this.
  // A multi-part workout steps only inside the part that is on screen.
  const currentPart = starts[index]?.part;
  const inPart = starts.filter((start) => start.part === currentPart);
  const local = inPart.findIndex((start) => start.at === starts[index]?.at);
  if (local < 0) return state;
  const nextLocal = Math.min(inPart.length - 1, Math.max(0, local + direction));
  const target = inPart[nextLocal]?.at;
  if (target == null) return state;
  return jumpToElapsed(state, target, nowMs);
}

export function reconcile(state: EngineState, nowMs: number): EngineState {
  if (state.status !== 'running') return state;
  const elapsed = elapsedMs(state, nowMs);
  const total = totalDurationMs(state.segments);
  if (Number.isFinite(total) && elapsed >= total) return markFinished(state, total, false);
  return state;
}

/**
 * Map a batch of cues that share a moment to the sounds that should play.
 * A round ending into rest is one bell. Back-to-back work (EMOM) is one start beep.
 * The final horn replaces the last round-end bell.
 */
function soundForVoice(count: VoiceCount): SoundName {
  switch (count) {
    case 3:
      return 'three';
    case 2:
      return 'two';
    case 1:
      return 'one';
    default: {
      const unexpected: never = count;
      return unexpected;
    }
  }
}

/**
 * The part chime replaces the start horn (or the bell) at a part change, so a
 * new part never sounds like a new round. The final horn still wins.
 */
export function soundsForCues(cues: Cue[]): SoundName[] {
  if (cues.length === 0) return [];
  const hasFinished = cues.some((cue) => cue.type === 'finished');
  const hasPart = cues.some((cue) => cue.type === 'part');
  const hasWarning = cues.some((cue) => cue.type === 'warning');
  const hasTick = cues.some((cue) => cue.type === 'tick');
  const hasLead = cues.some((cue) => cue.type === 'phase' && cue.phase === 'leadIn');
  const hasWork = cues.some((cue) => cue.type === 'phase' && cue.phase === 'work');
  const hasRest = cues.some((cue) => cue.type === 'phase' && cue.phase === 'rest');
  const hasRoundEnd = cues.some((cue) => cue.type === 'roundEnd');
  const voiceCounts = new Set<VoiceCount>();
  for (const cue of cues) {
    if (cue.type === 'voice') voiceCounts.add(cue.count);
  }

  const sounds: SoundName[] = [];
  if (hasLead || hasTick) sounds.push('tick');
  for (const count of FINAL_BEEP_SECONDS) {
    if (voiceCounts.has(count)) sounds.push(soundForVoice(count));
  }
  if (hasWarning) sounds.push('warning');
  if (hasFinished) {
    sounds.push('bell');
    return sounds;
  }
  if (hasPart) {
    sounds.push('part');
    return sounds;
  }
  if (hasRoundEnd && hasWork && !hasRest) {
    sounds.push('start');
    return sounds;
  }
  if (hasRoundEnd || hasRest) sounds.push('bell');
  if (hasWork) sounds.push('start');
  return sounds;
}
