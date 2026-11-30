import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';

import { defaultConfig } from '@/src/timer/presets';
import type { TimerConfig } from '@/src/timer/types';

export interface TimerSession {
  config: TimerConfig;
  label: string;
}

interface TimerSessionContextValue {
  session: TimerSession;
  setSession: (session: TimerSession) => void;
  /** Goes up on every setSession. The timer route keys its screen on it, so a new session remounts the clock. */
  run: number;
}

const TimerSessionContext = createContext<TimerSessionContextValue | null>(null);

const INITIAL_SESSION: TimerSession = {
  config: defaultConfig('amrap'),
  label: 'AMRAP',
};

export function TimerSessionProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<{ session: TimerSession; run: number }>({ session: INITIAL_SESSION, run: 0 });
  const setSession = useCallback((session: TimerSession) => {
    setState((current) => ({ session, run: current.run + 1 }));
  }, []);
  const value = useMemo(() => ({ session: state.session, run: state.run, setSession }), [setSession, state]);
  return <TimerSessionContext.Provider value={value}>{children}</TimerSessionContext.Provider>;
}

export function useTimerSession(): TimerSessionContextValue {
  const value = useContext(TimerSessionContext);
  if (!value) {
    throw new Error('useTimerSession must be used within TimerSessionProvider');
  }
  return value;
}
