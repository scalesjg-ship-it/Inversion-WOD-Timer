import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import Constants from 'expo-constants';
import { AppState, Platform } from 'react-native';

import { usePreferences } from '@/src/preferences/PreferencesProvider';
import { useOptionalPhoneSendBeat } from '@/src/remote/phone/PhoneRemoteProvider';

import { emitBeat, subscribeBeats } from './bus';
import { frameForPaint, IDLE_ANCHOR, projectBeat, reduceBeat, BEAT_FRAME_MS, type BeatAnchor, type BeatProjection, type BeatTick } from './clock';
import { createOnsetDetector } from './detect';
import { beginMeter, describeMeter, readSimBpm, stopMeter, subscribeLevels, type MeterReading } from './meter';
import { beatListenPlan, type BeatListenPlan, type BeatPlatform } from './source';
import { tempoFromTaps } from './tempo';
import { clampBpm, clampSensitivity, isBeatRingStyle, stepBpm, stepSensitivity, type BeatRingStyle } from './types';
import { engineRestartDecision } from './watchdog';

const IDLE_FRAME: BeatProjection = { source: 'idle', bpm: 0, phase: 0, energy: 0.18 };

interface BeatStatus {
  source: BeatProjection['source'];
  bpm: number;
}

interface BeatContextValue {
  plan: BeatListenPlan;
  reading: MeterReading;
  status: BeatStatus;
  setEnabled: (on: boolean) => Promise<void>;
  setStyle: (style: BeatRingStyle) => void;
  setSensitivity: (value: number) => void;
  stepSensitivityBy: (direction: -1 | 1) => void;
  tap: () => number;
  stepTempo: (direction: -1 | 1) => void;
  subscribeFrame: (listener: (frame: BeatProjection) => void) => () => void;
}

const BeatContext = createContext<BeatContextValue | null>(null);

function readPlatform(): BeatPlatform {
  const constants = Platform.constants as { Manufacturer?: string; Brand?: string };
  const maker = `${constants?.Manufacturer ?? ''} ${constants?.Brand ?? ''}`.toLowerCase();
  let fireTv = maker.includes('amazon');
  if (Constants.expoConfig?.extra && (Constants.expoConfig.extra as { fireTv?: boolean }).fireTv === true) fireTv = true;
  return { os: Platform.OS, tv: Platform.isTV === true, fireTv };
}

export function BeatProvider({ children }: { children: ReactNode }) {
  const { preferences, update } = usePreferences();
  const plan = useMemo(() => beatListenPlan(readPlatform()), []);
  const [reading, setReading] = useState<MeterReading>({ listening: false, permission: 'unknown', detail: 'idle' });
  const [status, setStatus] = useState<BeatStatus>({ source: 'idle', bpm: 0 });
  const anchor = useRef<BeatAnchor>(IDLE_ANCHOR);
  const taps = useRef<number[]>([]);
  const frameListeners = useRef(new Set<(frame: BeatProjection) => void>());
  const sensitivity = preferences.beatRingSensitivity;
  const savedBpm = preferences.beatRingBpm;
  const enabled = preferences.beatRing;
  const sendBeat = useOptionalPhoneSendBeat();
  const lastBeatLog = useRef(0);
  const restarts = useRef(0);
  const lastRestartAt = useRef(0);
  const appActive = useRef(AppState.currentState === 'active');

  useEffect(() => {
    anchor.current = { ...anchor.current, manualBpm: clampBpm(savedBpm) };
  }, [savedBpm]);

  useEffect(() => {
    if (!enabled || !plan.listen) {
      stopMeter();
      return undefined;
    }
    let cancelled = false;
    // Resume a permission that was already granted. This does not prompt.
    void beginMeter(false).then((next) => {
      if (!cancelled) setReading(next);
    });
    return () => {
      cancelled = true;
      stopMeter();
    };
  }, [enabled, plan.listen]);

  useEffect(() => {
    if (!enabled || !plan.listen) return undefined;
    const detector = createOnsetDetector(sensitivity);
    return subscribeLevels((level) => {
      if (__DEV__) {
        const now = Date.now();
        if (now - lastBeatLog.current >= 500) {
          lastBeatLog.current = now;
          console.log(`[beat] level ${level.toFixed(3)}`);
        }
      }
      const sample = detector.push(level, Date.now());
      if (!sample.beat) return;
      emitBeat({ origin: 'mic', t: Date.now(), bpm: sample.bpm });
    });
  }, [enabled, plan.listen, sensitivity]);

  useEffect(() => {
    if (!enabled) return undefined;
    return subscribeBeats((tick) => {
      anchor.current = reduceBeat(anchor.current, tick, savedBpm);
      if (tick.origin === 'mic' && Platform.isTV !== true) sendBeat(tick.t, tick.bpm);
    });
  }, [enabled, savedBpm, sendBeat]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (next) => {
      appActive.current = next === 'active';
    });
    return () => sub.remove();
  }, []);

  useEffect(() => {
    if (!enabled) return undefined;
    const tick = () => {
      try {
        const now = Date.now();
        const next = frameForPaint(anchor.current, now, savedBpm);
        for (const listener of frameListeners.current) listener(next);
        setStatus((current) => (current.source === next.source && current.bpm === next.bpm ? current : { source: next.source, bpm: next.bpm }));
      } catch {
        // A bad frame must not stop the clock. The next tick still paints.
      }
    };
    const timer = setInterval(tick, BEAT_FRAME_MS);
    tick();
    return () => clearInterval(timer);
  }, [enabled, savedBpm]);

  useEffect(() => {
    const bpm = Math.round(readSimBpm());
    if (bpm < 40 || bpm > 220) return undefined;
    // UI tests pass -AmericanaBeatSim. The ticks are the same remote beats a paired phone sends.
    const period = Math.max(250, Math.round(60000 / bpm));
    const timer = setInterval(() => emitBeat({ origin: 'remote', t: Date.now(), bpm }), period);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!enabled || !plan.listen) return undefined;
    const timer = setInterval(() => {
      if (!appActive.current) return;
      void describeMeter().then((next) => {
        setReading((current) =>
          current.listening === next.listening && current.permission === next.permission && current.detail === next.detail
            ? current
            : next,
        );
        const decision = engineRestartDecision({
          enabled: true,
          appActive: appActive.current,
          listening: next.listening,
          restarts: restarts.current,
          now: Date.now(),
          lastRestartAt: lastRestartAt.current,
        });
        restarts.current = decision.restarts;
        lastRestartAt.current = decision.lastRestartAt;
        if (!decision.restart) return;
        void beginMeter(false).then((started) => {
          if (!started.listening) return;
          setReading(started);
        });
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [enabled, plan.listen]);

  const setEnabled = useCallback(
    async (on: boolean) => {
      await update({ beatRing: on });
      if (!on) {
        stopMeter();
        setReading({ listening: false, permission: 'unknown', detail: 'idle' });
        setStatus({ source: 'idle', bpm: 0 });
        return;
      }
      if (!plan.listen) {
        setReading({ listening: false, permission: 'unavailable', detail: 'no-mic' });
        return;
      }
      setReading(await beginMeter(true));
    },
    [plan.listen, update],
  );

  const setStyle = useCallback(
    (style: BeatRingStyle) => {
      if (!isBeatRingStyle(style)) return;
      void update({ beatRingStyle: style });
    },
    [update],
  );

  const setSensitivityValue = useCallback(
    (value: number) => {
      void update({ beatRingSensitivity: clampSensitivity(value) });
    },
    [update],
  );

  const stepSensitivityBy = useCallback(
    (direction: -1 | 1) => {
      void update({ beatRingSensitivity: stepSensitivity(sensitivity, direction) });
    },
    [sensitivity, update],
  );

  const tap = useCallback(() => {
    const now = Date.now();
    const next = tempoFromTaps(taps.current, now);
    taps.current = next.stamps;
    if (next.bpm > 0) {
      const tick: BeatTick = { origin: 'manual', t: now, bpm: next.bpm };
      anchor.current = reduceBeat(anchor.current, tick, next.bpm);
      emitBeat(tick);
      void update({ beatRingBpm: next.bpm });
    }
    return next.bpm;
  }, [update]);

  const stepTempo = useCallback(
    (direction: -1 | 1) => {
      const bpm = stepBpm(savedBpm, direction);
      const tick: BeatTick = { origin: 'manual', t: Date.now(), bpm };
      anchor.current = reduceBeat(anchor.current, tick, bpm);
      emitBeat(tick);
      void update({ beatRingBpm: bpm });
    },
    [savedBpm, update],
  );

  const subscribeFrame = useCallback((listener: (frame: BeatProjection) => void) => {
    frameListeners.current.add(listener);
    listener(projectBeat(anchor.current, Date.now(), anchor.current.manualBpm));
    return () => {
      frameListeners.current.delete(listener);
    };
  }, []);

  const value = useMemo<BeatContextValue>(
    () => ({
      plan,
      reading,
      status,
      setEnabled,
      setStyle,
      setSensitivity: setSensitivityValue,
      stepSensitivityBy,
      tap,
      stepTempo,
      subscribeFrame,
    }),
    [plan, reading, setEnabled, setSensitivityValue, setStyle, status, stepSensitivityBy, stepTempo, subscribeFrame, tap],
  );

  return <BeatContext.Provider value={value}>{children}</BeatContext.Provider>;
}

export function useBeat(): BeatContextValue {
  const value = useContext(BeatContext);
  if (!value) throw new Error('useBeat must be used within BeatProvider');
  return value;
}

/** The drawing subscribes on its own so the rest of the app does not render every frame. */
export function useBeatFrame(active: boolean): BeatProjection {
  const beat = useBeat();
  const [frame, setFrame] = useState<BeatProjection>(IDLE_FRAME);
  useEffect(() => {
    if (!active) return undefined;
    return beat.subscribeFrame(setFrame);
  }, [active, beat]);
  return active ? frame : IDLE_FRAME;
}
