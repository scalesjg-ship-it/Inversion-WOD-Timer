import { useCallback, useEffect, useRef } from 'react';
import { Platform } from 'react-native';

import type { RemoteCommandName } from '@/src/remote/protocol';

import { noteCompletedPhoneSession } from './prompt';

/**
 * Count a TV workout this phone started (Start or a preset) once that TV
 * reports finished. Resume, seek, and a clock that was already going do not.
 */
export function usePhoneRemoteReview(
  send: (name: RemoteCommandName, presetId?: string) => boolean,
  phase: string | null,
): (name: RemoteCommandName, presetId?: string) => boolean {
  const started = useRef(false);
  const noted = useRef(false);
  const alive = useRef(false);
  const phaseRef = useRef<string | null>(null);

  useEffect(() => {
    if (Platform.OS !== 'ios' || Platform.isTV) return undefined;
    const before = phaseRef.current;
    phaseRef.current = phase;
    if (phase !== 'finished') {
      noted.current = false;
      alive.current = false;
      return undefined;
    }
    if (before === null || before === 'finished' || !started.current || noted.current) return undefined;
    noted.current = true;
    started.current = false;
    alive.current = true;
    noteCompletedPhoneSession(() => alive.current);
    return () => {
      alive.current = false;
    };
  }, [phase]);

  return useCallback(
    (name: RemoteCommandName, presetId?: string) => {
      const ok = send(name, presetId);
      if (ok && Platform.OS === 'ios' && !Platform.isTV) {
        if (name === 'start' || name === 'preset') {
          started.current = true;
          noted.current = false;
        } else if (name === 'reset') {
          started.current = false;
          alive.current = false;
        }
      }
      return ok;
    },
    [send],
  );
}
