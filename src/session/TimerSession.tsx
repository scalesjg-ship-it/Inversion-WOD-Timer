import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';

import {
  captureActiveWorkout,
  isLiveWorkoutStatus,
  workoutStartedAtMs,
} from '@/src/timer/activeWorkout';
import { clearActiveWorkout, loadActiveWorkout, saveActiveWorkout } from '@/src/timer/activeWorkoutStorage';
import { defaultConfig } from '@/src/timer/presets';
import {
  EMPTY_COUNTER,
  countRound as countRoundPure,
  setReps as setRepsPure,
  undoRound as undoRoundPure,
  trimCounterTo,
  type RoundCounter,
} from '@/src/timer/roundCounter';
import type { EngineState, Phase, TimerConfig, TimerMode } from '@/src/timer/types';

export interface TimerSession {
  config: TimerConfig;
  label: string;
}

/** The round count for the open timer. Saved with the active workout so a relaunch keeps the tally. */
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
  /** False until the persisted workout, if any, has been read. */
  ready: boolean;
  /** Restored clock after a relaunch or remount. Null for a fresh start. */
  restoredEngine: EngineState | null;
  /** True once after launch when a live workout should reopen on the timer screen. */
  resumeTimer: boolean;
  acknowledgeResume: () => void;
  rememberEngine: (engine: EngineState) => void;
  /** Explicit reset, exit, or dismiss. Drops the saved workout. */
  dismissActiveWorkout: () => void;
}

const TimerSessionContext = createContext<TimerSessionContextValue | null>(null);

const INITIAL_SESSION: TimerSession = {
  config: defaultConfig('amrap'),
  label: 'AMRAP',
};

export function TimerSessionProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<{ session: TimerSession; run: number }>({ session: INITIAL_SESSION, run: 0 });
  const [counter, setCounterState] = useState<RoundCounter>(EMPTY_COUNTER);
  const [ready, setReady] = useState(false);
  const [restoredEngine, setRestoredEngine] = useState<EngineState | null>(null);
  const [resumeTimer, setResumeTimer] = useState(false);
  // Taps can arrive faster than a render (a phone and the TV remote at once),
  // so every change reads and writes the latest value through this ref.
  const counterRef = useRef<RoundCounter>(EMPTY_COUNTER);
  const sessionRef = useRef<TimerSession>(INITIAL_SESSION);
  const engineRef = useRef<EngineState | null>(null);
  const startedAtRef = useRef<number | null>(null);

  const persistLive = useCallback((nowMs = Date.now()) => {
    const engine = engineRef.current;
    if (!engine || !isLiveWorkoutStatus(engine.status)) return;
    const startedAtMs = startedAtRef.current ?? workoutStartedAtMs(engine, nowMs);
    startedAtRef.current = startedAtMs;
    const document = captureActiveWorkout({
      label: sessionRef.current.label,
      engine,
      rounds: counterRef.current,
      nowMs,
      startedAtMs,
    });
    if (document) void saveActiveWorkout(document);
  }, []);

  const commit = useCallback(
    (next: RoundCounter) => {
      counterRef.current = next;
      setCounterState(next);
      persistLive();
    },
    [persistLive],
  );

  useEffect(() => {
    let cancelled = false;
    void loadActiveWorkout().then((restored) => {
      if (cancelled) return;
      if (restored) {
        const session = { config: restored.config, label: restored.label };
        sessionRef.current = session;
        engineRef.current = restored.engine;
        startedAtRef.current = restored.startedAtMs;
        counterRef.current = restored.rounds;
        setCounterState(restored.rounds);
        setRestoredEngine(restored.engine);
        setState({ session, run: 1 });
        setResumeTimer(true);
        persistLive();
      }
      setReady(true);
    });
    return () => {
      cancelled = true;
    };
  }, [persistLive]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (next) => {
      if (next === 'inactive' || next === 'background') persistLive();
    });
    return () => sub.remove();
  }, [persistLive]);

  const setSession = useCallback(
    (session: TimerSession) => {
      sessionRef.current = session;
      engineRef.current = null;
      startedAtRef.current = null;
      setRestoredEngine(null);
      setResumeTimer(false);
      commit(EMPTY_COUNTER);
      void clearActiveWorkout();
      setState((current) => ({ session, run: current.run + 1 }));
    },
    [commit],
  );

  const rememberEngine = useCallback(
    (engine: EngineState) => {
      engineRef.current = engine;
      setRestoredEngine(engine.status === 'idle' ? null : engine);
      if (!isLiveWorkoutStatus(engine.status)) {
        startedAtRef.current = null;
        void clearActiveWorkout();
        return;
      }
      persistLive();
    },
    [persistLive],
  );

  const dismissActiveWorkout = useCallback(() => {
    engineRef.current = null;
    startedAtRef.current = null;
    setRestoredEngine(null);
    setResumeTimer(false);
    void clearActiveWorkout();
  }, []);

  const acknowledgeResume = useCallback(() => setResumeTimer(false), []);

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
    () => ({
      session: state.session,
      run: state.run,
      setSession,
      rounds,
      ready,
      restoredEngine,
      resumeTimer,
      acknowledgeResume,
      rememberEngine,
      dismissActiveWorkout,
    }),
    [
      acknowledgeResume,
      dismissActiveWorkout,
      ready,
      rememberEngine,
      restoredEngine,
      resumeTimer,
      rounds,
      setSession,
      state,
    ],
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
