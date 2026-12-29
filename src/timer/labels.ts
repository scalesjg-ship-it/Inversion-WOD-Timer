import { configForPart } from './engine';
import { formatCountdown, formatCountUp, formatSeconds } from './format';
import type { Phase, TimerConfig, TimerMode, TimerSnapshot } from './types';

export function modeTitle(mode: TimerMode): string {
  switch (mode) {
    case 'forTime':
      return 'For Time';
    case 'amrap':
      return 'AMRAP';
    case 'emom':
      return 'EMOM';
    case 'intervals':
      return 'Intervals';
    case 'countdown':
      return 'Countdown';
    case 'multi':
      return 'Multi-part';
    default: {
      const exhaustive: never = mode;
      return exhaustive;
    }
  }
}

export function phaseLabel(phase: Phase, mode: TimerMode): string {
  switch (phase) {
    case 'idle':
      return modeTitle(mode);
    case 'leadIn':
      return 'Get ready';
    case 'work':
      switch (mode) {
        case 'forTime':
          return 'For time';
        case 'amrap':
          return 'AMRAP';
        case 'emom':
          return 'Work';
        case 'intervals':
          return 'Work';
        case 'countdown':
          return 'Countdown';
        case 'multi':
          return 'Work';
        default: {
          const exhaustive: never = mode;
          return exhaustive;
        }
      }
    case 'rest':
      return 'Rest';
    case 'finished':
      return mode === 'forTime' ? 'Time' : 'Done';
    default: {
      const exhaustive: never = phase;
      return exhaustive;
    }
  }
}

/**
 * The mode the clock is showing right now. A multi-part workout shows the
 * current part's mode, so an AMRAP part reads "AMRAP" and a Tabata part "Work".
 * At the finish it reads "Done" whatever the last part was.
 */
export function activeMode(snapshot: Pick<TimerSnapshot, 'part' | 'phase'>, config: TimerConfig): TimerMode {
  if (config.mode !== 'multi') return config.mode;
  if (snapshot.phase === 'finished') return 'multi';
  return configForPart(config, snapshot.part).mode;
}

/**
 * The number of seconds the warning banner and the warning notification name.
 * Countdown and multi-part workouts store that on the active part (a warning
 * length, or the shortest mark of at least ten seconds). A notification can
 * pass the seconds left in the phase so a 60 second mark is not labeled 10.
 */
export function warningAnnounceSeconds(
  config: TimerConfig,
  part?: number,
  remainingMs?: number,
): number {
  const active = configForPart(config, part);
  if (active.warningSeconds > 0) return active.warningSeconds;
  if (remainingMs != null && Number.isFinite(remainingMs) && remainingMs > 0) {
    return Math.max(1, Math.round(remainingMs / 1000));
  }
  const marks = (active.warningMarksSeconds ?? []).filter((mark) => mark > 0 && mark < active.workSeconds);
  const longMarks = marks.filter((mark) => mark >= 10);
  if (longMarks.length > 0) return Math.min(...longMarks);
  if (marks.length === 0) return 0;
  return Math.max(...marks);
}

export function snapshotPhaseLabel(snapshot: TimerSnapshot, config: TimerConfig): string {
  if (config.mode === 'multi' && snapshot.phase === 'idle') return modeTitle('multi');
  return phaseLabel(snapshot.phase, activeMode(snapshot, config));
}

export function roundLabel(snapshot: TimerSnapshot, config: TimerConfig): string {
  if (config.mode === 'multi') {
    if (snapshot.betweenParts) return 'Rest between parts';
    if (snapshot.phase === 'finished') {
      const parts = config.parts?.length ?? 0;
      return parts === 1 ? '1 part' : `${parts} parts`;
    }
  }
  const active = configForPart(config, snapshot.part);
  if (active.mode === 'forTime') {
    return active.workSeconds > 0 ? `Cap ${formatSeconds(active.workSeconds)}` : 'No cap';
  }
  if (active.mode === 'amrap') return 'As many as you can';
  if (active.mode === 'countdown') return 'Countdown';
  if (snapshot.phase === 'idle' || snapshot.phase === 'leadIn') {
    const noun = active.rounds === 1 ? 'round' : 'rounds';
    return `${active.rounds} ${noun}`;
  }
  const round = Math.max(snapshot.round, 1);
  return `Round ${round} of ${active.rounds}`;
}

/** "Part 2 of 3 · EMOM 10 × 01:00". Null on a single-mode timer. */
export function partLabel(snapshot: TimerSnapshot): string | null {
  if (snapshot.part == null || !snapshot.totalParts) return null;
  const head = `Part ${snapshot.part + 1} of ${snapshot.totalParts}`;
  return snapshot.partName ? `${head} · ${snapshot.partName}` : head;
}

/** "Next: Tabata", or "Last part". Null on a single-mode timer and at the finish. */
export function nextPartLabel(snapshot: TimerSnapshot): string | null {
  if (snapshot.part == null || !snapshot.totalParts || snapshot.phase === 'finished') return null;
  if (snapshot.nextPartName) return `Next: ${snapshot.nextPartName}`;
  return 'Last part';
}

/** The clock re-renders when this changes: the digits, the phase, or the round. */
export function clockFrameKey(snapshot: TimerSnapshot, config: TimerConfig): string {
  return `${formatSnapshot(snapshot, config)}|${snapshot.phase}|${snapshot.round}`;
}

export function formatSnapshot(snapshot: TimerSnapshot, config: TimerConfig): string {
  const active = configForPart(config, snapshot.part);
  const forTime = active.mode === 'forTime' && !snapshot.betweenParts;
  const countUp = forTime && snapshot.phase !== 'leadIn' && snapshot.phase !== 'idle';
  if (countUp || (forTime && snapshot.phase === 'idle')) {
    return formatCountUp(snapshot.displayMs);
  }
  return formatCountdown(snapshot.displayMs);
}
