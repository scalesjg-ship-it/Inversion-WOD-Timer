/** `multi` runs an ordered list of parts, each one of the other modes. */
export type TimerMode = 'forTime' | 'amrap' | 'emom' | 'intervals' | 'countdown' | 'multi';

/** The modes a part of a multi-part workout can use. */
export type PartMode = Exclude<TimerMode, 'multi'>;

export type Phase = 'idle' | 'leadIn' | 'work' | 'rest' | 'finished';

export type EngineStatus = 'idle' | 'running' | 'paused' | 'finished';

/** One part of a multi-part workout. */
export interface WorkoutPart {
  /** Shown on the clock and announced at the part change, for example "AMRAP 12:00" or "Tabata". */
  name: string;
  /**
   * A single-mode setup. Its lead-in is ignored: the workout's lead-in runs
   * once, before the first part.
   */
  config: TimerConfig;
  /** Rest before the next part. The last part never rests after itself. */
  restAfterSeconds: number;
}

export interface TimerConfig {
  mode: TimerMode;
  leadInSeconds: number;
  /** Work length in seconds. For Time uses this as the cap; 0 means no cap. AMRAP uses it as the total time. EMOM uses it as the interval. */
  workSeconds: number;
  restSeconds: number;
  rounds: number;
  /** Seconds before the end of a work segment to fire the warning. 0 disables it. */
  warningSeconds: number;
  /**
   * Remaining-second marks that beep during a countdown.
   * Marks of 3, 2, and 1 are short ticks. Longer marks are warning horns.
   */
  warningMarksSeconds?: number[];
  /** Mode `multi` only: the parts, in order. A single-mode timer has none. */
  parts?: WorkoutPart[];
}

export interface Segment {
  phase: 'leadIn' | 'work' | 'rest';
  durationMs: number;
  round: number;
  /** Offset from the start of the segment when the warning cue fires. */
  warningOffsetMs?: number;
  /** Extra beeps inside a countdown work segment, measured from the segment start. */
  extraCues?: { offsetMs: number; kind: 'warning' | 'tick'; remainingMs: number }[];
  /** Multi-part only: the index of the part this segment belongs to. */
  part?: number;
  /** Multi-part only: the rest between `part` and the next part. */
  between?: boolean;
}

export type VoiceCount = 3 | 2 | 1;

export type Cue =
  | { type: 'phase'; phase: 'leadIn' | 'work' | 'rest'; round: number }
  | { type: 'tick'; remainingMs: number }
  | { type: 'voice'; count: VoiceCount }
  | { type: 'warning'; round: number }
  | { type: 'roundEnd'; round: number }
  /** A new part begins (the second part onward). It has its own sound, apart from a round change. */
  | { type: 'part'; part: number; name: string }
  | { type: 'finished' };

/** Voice countdown is a device preference. Off keeps today's beeps. */
export interface CueScheduleOptions {
  voiceCountdown?: boolean;
}

export interface EngineState {
  config: TimerConfig;
  segments: Segment[];
  status: EngineStatus;
  /** Timer-time already accumulated before the current running stretch. */
  elapsedBeforeRunMs: number;
  /** Wall clock when the current running stretch began. */
  runStartedAtMs: number | null;
  /** Set when the athlete stops a count-up clock before a cap. */
  completedElapsedMs: number | null;
}

export interface TimerSnapshot {
  phase: Phase;
  round: number;
  totalRounds: number;
  displayMs: number;
  remainingInPhaseMs: number;
  elapsedInPhaseMs: number;
  warningActive: boolean;
  running: boolean;
  paused: boolean;
  totalElapsedMs: number;
  segmentIndex: number;
  /** Multi-part only: the current part (0-based). During the rest between parts, the part that just ended. */
  part?: number;
  totalParts?: number;
  partName?: string;
  /** Multi-part only: the part after this one, or null on the last part. */
  nextPartName?: string | null;
  /** Multi-part only: this is the rest between two parts. */
  betweenParts?: boolean;
}

/** `part` is the part-change chime. Every other sound is shared with single-mode timers. */
export type SoundName = 'tick' | 'warning' | 'start' | 'bell' | 'three' | 'two' | 'one' | 'part';

export interface TimedCue {
  atElapsedMs: number;
  cue: Cue;
}
