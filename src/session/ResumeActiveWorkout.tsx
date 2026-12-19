import { router, usePathname } from 'expo-router';
import { useEffect } from 'react';

import { useTimerSession } from '@/src/session/TimerSession';

/**
 * After a process kill the stack opens on Home. A still-live saved workout
 * has to put the athlete back on the clock, at the real elapsed time.
 */
export function ResumeActiveWorkout() {
  const { ready, resumeTimer, acknowledgeResume } = useTimerSession();
  const pathname = usePathname();

  useEffect(() => {
    if (!ready || !resumeTimer) return;
    acknowledgeResume();
    if (pathname === '/timer') return;
    router.push('/timer');
  }, [acknowledgeResume, pathname, ready, resumeTimer]);

  return null;
}
