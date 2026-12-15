import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';

import { clearScheduledCues, syncScheduledCues } from '@/src/audio/cueScheduler';
import { playCueBatch, stopSounds } from '@/src/audio/sounds';

import { openCueClock, stepCueClock } from './cueClock';
import {
  adoptClock,
  complete,
  createInitial,
  cuesBetween,
  elapsedMs,
  pause,
  project,
  reset,
  seekBy,
  stepRound,
} from './engine';
import { clockFrameKey } from './labels';
import { nextResyncElapsedMs, notificationPlan, pendingLimitFor } from './notificationPlan';
import type { CueScheduleOptions, EngineState, TimerConfig, TimerSnapshot } from './types';

interface UseTimerOptions {
  autoStart?: boolean;
  gymName: string;
  voiceCountdown?: boolean;
}

export function useTimer(config: TimerConfig, options: UseTimerOptions) {
  const [state, setState] = useState<EngineState>(() => createInitial(config));
  const [now, setNow] = useState(() => Date.now());
  const stateRef = useRef(state);
  const lastElapsedRef = useRef(-1);
  const gymNameRef = useRef(options.gymName);
  const voiceRef = useRef(options.voiceCountdown === true);
  /** Timer time at which the capped notification plan needs to be scheduled again. */
  const resyncAtRef = useRef<number | null>(null);
  const shownFrame = useRef('');

  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  useEffect(() => {
    gymNameRef.current = options.gymName;
  }, [options.gymName]);

  /**
   * Schedule the locked-screen cues for a running clock. Android queues the
   * whole workout. iOS queues a window, reserved for later part changes and
   * bells, and this refreshes that window before the halfway cue.
   */
  const scheduleCues = useCallback((next: EngineState, wall: number) => {
    const cueOpts = { voiceCountdown: voiceRef.current };
    void syncScheduledCues(next, wall, gymNameRef.current, cueOpts);
    resyncAtRef.current = nextResyncElapsedMs(
      notificationPlan(next, gymNameRef.current, cueOpts),
      next,
      wall,
      pendingLimitFor(Platform.OS),
    );
  }, []);

  const clearCues = useCallback(() => {
    resyncAtRef.current = null;
    void clearScheduledCues();
  }, []);

  useEffect(() => {
    voiceRef.current = options.voiceCountdown === true;
    const current = stateRef.current;
    if (current.status !== 'running') return;
    scheduleCues(current, Date.now());
  }, [options.voiceCountdown, scheduleCues]);

  // Locking the phone suspends JavaScript, so the queue has to be rewritten
  // on the way to the background, while the process can still schedule alarms.
  // Coming back replaces whatever already fired.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (next) => {
      if (next !== 'active' && next !== 'inactive' && next !== 'background') return;
      const current = stateRef.current;
      if (current.status === 'running') scheduleCues(current, Date.now());
    });
    return () => sub.remove();
  }, [scheduleCues]);

  const publish = useCallback((next: EngineState, wall: number) => {
    stateRef.current = next;
    setState(next);
    setNow(wall);
  }, []);

  function cueOptions(): CueScheduleOptions {
    return { voiceCountdown: voiceRef.current };
  }

  useEffect(() => {
    const id = setInterval(() => {
      const wall = Date.now();
      const current = stateRef.current;
      if (current.status !== 'running') return;
      const frame = clockFrameKey(project(current, wall), current.config);
      if (frame !== shownFrame.current) {
        shownFrame.current = frame;
        setNow(wall);
      }
      const step = stepCueClock(
        current,
        lastElapsedRef.current,
        wall,
        AppState.currentState === 'active',
        cueOptions(),
      );
      if (step.cuesToPlay.length > 0) void playCueBatch(step.cuesToPlay);
      lastElapsedRef.current = step.lastElapsed;
      const next = step.next;
      const elapsed = step.lastElapsed;
      if (next.status !== current.status) {
        stateRef.current = next;
        setState(next);
        if (next.status === 'finished') clearCues();
        return;
      }
      const resyncAt = resyncAtRef.current;
      if (resyncAt !== null && elapsed >= resyncAt) scheduleCues(next, wall);
    }, 80);
    return () => clearInterval(id);
  }, [clearCues, scheduleCues]);

  const startTimer = useCallback((wall = Date.now()) => {
    const step = openCueClock(stateRef.current, wall, AppState.currentState === 'active', cueOptions());
    lastElapsedRef.current = step.lastElapsed;
    publish(step.next, wall);
    if (step.cuesToPlay.length > 0) void playCueBatch(step.cuesToPlay);
    scheduleCues(step.next, wall);
  }, [publish, scheduleCues]);

  const pauseTimer = useCallback((wall = Date.now()) => {
    const next = pause(stateRef.current, wall);
    lastElapsedRef.current = elapsedMs(next, wall);
    stopSounds();
    publish(next, wall);
    clearCues();
  }, [clearCues, publish]);

  const resetTimer = useCallback(() => {
    const next = reset(stateRef.current);
    lastElapsedRef.current = -1;
    stopSounds();
    publish(next, Date.now());
    clearCues();
  }, [clearCues, publish]);

  const completeTimer = useCallback(() => {
    const wall = Date.now();
    const next = complete(stateRef.current, wall);
    const elapsed = elapsedMs(next, wall);
    lastElapsedRef.current = elapsed;
    stopSounds();
    publish(next, wall);
    if (next.status === 'finished') {
      clearCues();
      return;
    }
    // A For Time part finished early: the clock landed on the next part (or
    // the rest before it), so play that boundary's cue and keep going.
    if (AppState.currentState === 'active') {
      void playCueBatch(cuesBetween(next, elapsed - 1, elapsed, cueOptions()));
    }
    if (next.status === 'running') scheduleCues(next, wall);
    else clearCues();
  }, [clearCues, publish, scheduleCues]);

  const moveClock = useCallback((next: EngineState, wall: number) => {
    lastElapsedRef.current = elapsedMs(next, wall);
    stopSounds();
    publish(next, wall);
    if (next.status === 'running') scheduleCues(next, wall);
    else clearCues();
  }, [clearCues, publish, scheduleCues]);

  const seekTimer = useCallback((seconds: number, wall = Date.now()) => {
    moveClock(seekBy(stateRef.current, seconds * 1000, wall), wall);
  }, [moveClock]);

  const stepRoundTimer = useCallback((direction: -1 | 1, wall = Date.now()) => {
    moveClock(stepRound(stateRef.current, direction, wall), wall);
  }, [moveClock]);

  /** Move onto the phone's shared session. `elapsed` is the workout time at `wall`. */
  const adoptTimer = useCallback((elapsed: number, running: boolean, wall = Date.now()) => {
    const next = adoptClock(stateRef.current, elapsed, running, wall);
    lastElapsedRef.current = elapsedMs(next, wall);
    stopSounds();
    publish(next, wall);
    if (next.status === 'running') scheduleCues(next, wall);
    else clearCues();
    return true;
  }, [clearCues, publish, scheduleCues]);

  const toggle = useCallback(() => {
    if (stateRef.current.status === 'running') pauseTimer();
    else startTimer();
  }, [pauseTimer, startTimer]);

  useEffect(() => {
    if (!options.autoStart) return undefined;
    startTimer();
    return () => {
      clearCues();
    };
  }, [clearCues, options.autoStart, startTimer]);

  const snapshot: TimerSnapshot = project(state, now);
  const readSnapshot = useCallback(() => project(stateRef.current, Date.now()), []);
  return {
    snapshot,
    readSnapshot,
    startTimer,
    pauseTimer,
    resetTimer,
    completeTimer,
    toggle,
    seekTimer,
    stepRoundTimer,
    adoptTimer,
    config: state.config,
  };
}
