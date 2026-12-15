import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react';

import { defaultConfig } from '@/src/timer/presets';
import {
  EMPTY_COUNTER,
  countRound as countRoundPure,
  setReps as setRepsPure,
  undoRound as undoRoundPure,
  trimCounterTo,
  type RoundCounter,
} from '@/src/timer/roundCounter';
import type { Phase, TimerConfig, TimerMode } from '@/src/timer/types';

export interface TimerSession {
  config: TimerConfig;
  label: string;
}

/** The round count for the open timer. In memory only: it is never saved or uploaded. */
export interface RoundCounterControls {
  counter: RoundCounter;
  /**
   * Count one round at this workout time. `mode` is the mode on the clock
   * (the current part, for a multi workout). `wallMs` debounces a double tap
   * while the workout clock is paused or finished. False when it was not counted.
   */
  countRound: (atMs: number, phase: Phase, mode: TimerMode, wallMs?: number) => boolean;
  /** Undo the last round. False when there was none. */
  undoRound: () => boolean;
  setReps: (reps: number | null) => void;
  /** A new attempt: Reset or Go again. */
  resetCounter: () => void;
  /** Drop rounds counted after this workout time. */
  trimTo: (atMs: number) => void;
}

interface TimerSessionContextValue {
  session: TimerSession;
  setSession: (session: TimerSession) => void;
  /** Goes up on every setSession. The timer route keys its screen on it, so a new session remounts the clock. */
  run: number;
  rounds: RoundCounterControls;
}

const TimerSessionContext = createContext<TimerSessionContextValue | null>(null);

const INITIAL_SESSION: TimerSession = {
  config: defaultConfig('amrap'),
  label: 'AMRAP',
};

export function TimerSessionProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<{ session: TimerSession; run: number }>({ session: INITIAL_SESSION, run: 0 });
  const [counter, setCounterState] = useState<RoundCounter>(EMPTY_COUNTER);
  // Taps can arrive faster than a render (a phone and the TV remote at once),
  // so every change reads and writes the latest value through this ref.
  const counterRef = useRef<RoundCounter>(EMPTY_COUNTER);

  const commit = useCallback((next: RoundCounter) => {
    counterRef.current = next;
    setCounterState(next);
  }, []);

  const setSession = useCallback(
    (session: TimerSession) => {
      commit(EMPTY_COUNTER);
      setState((current) => ({ session, run: current.run + 1 }));
    },
    [commit],
  );

  const countRound = useCallback(
    (atMs: number, phase: Phase, mode: TimerMode, wallMs?: number) => {
      const result = countRoundPure(counterRef.current, atMs, phase, mode, wallMs);
      if (result.counted) commit(result.counter);
      return result.counted;
    },
    [commit],
  );

  const undoRound = useCallback(() => {
    const before = counterRef.current;
    const next = undoRoundPure(before);
    if (next === before) return false;
    commit(next);
    return true;
  }, [commit]);

  const setReps = useCallback((reps: number | null) => commit(setRepsPure(counterRef.current, reps)), [commit]);
  const resetCounter = useCallback(() => commit(EMPTY_COUNTER), [commit]);
  const trimTo = useCallback((atMs: number) => {
    const next = trimCounterTo(counterRef.current, atMs);
    if (next !== counterRef.current) commit(next);
  }, [commit]);

  const rounds = useMemo<RoundCounterControls>(
    () => ({ counter, countRound, undoRound, setReps, resetCounter, trimTo }),
    [counter, countRound, resetCounter, setReps, trimTo, undoRound],
  );
  const value = useMemo(
    () => ({ session: state.session, run: state.run, setSession, rounds }),
    [rounds, setSession, state],
  );
  return <TimerSessionContext.Provider value={value}>{children}</TimerSessionContext.Provider>;
}

export function useTimerSession(): TimerSessionContextValue {
  const value = useContext(TimerSessionContext);
  if (!value) {
    throw new Error('useTimerSession must be used within TimerSessionProvider');
  }
  return value;
}
