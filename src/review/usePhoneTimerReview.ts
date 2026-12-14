import { useEffect, useRef } from 'react';

import { noteCompletedPhoneSession } from './prompt';

/**
 * Count a phone timer that actually ran and then reached finished.
 * Opening the screen starts the clock. Leaving before the end does not count.
 */
export function usePhoneTimerReview(enabled: boolean, running: boolean, phase: string): void {
  const sawRunning = useRef(false);
  const noted = useRef(false);

  useEffect(() => {
    if (!enabled) return undefined;
    if (running) sawRunning.current = true;
    if (phase !== 'finished') {
      noted.current = false;
      return undefined;
    }
    if (!sawRunning.current || noted.current) return undefined;
    noted.current = true;
    let alive = true;
    noteCompletedPhoneSession(() => alive);
    return () => {
      alive = false;
    };
  }, [enabled, phase, running]);
}
