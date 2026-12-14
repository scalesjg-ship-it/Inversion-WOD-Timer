import { createContext, useCallback, useContext, type ReactNode } from 'react';
import { Platform } from 'react-native';

import { usePhoneRemoteReview } from '@/src/review/usePhoneRemoteReview';

import { usePhoneRemote } from './usePhoneRemote';

type PhoneRemoteValue = ReturnType<typeof usePhoneRemote>;

const PhoneRemoteContext = createContext<PhoneRemoteValue | null>(null);

/**
 * The phone's pairing stays up for the whole session, not only while the
 * Remote tab is open, so Beat ring can forward beat timing from any screen.
 * A TV build does not open a phone socket.
 */
export function PhoneRemoteProvider({ children }: { children: ReactNode }) {
  const remote = usePhoneRemote(Platform.isTV !== true);
  const send = usePhoneRemoteReview(remote.send, remote.snapshot.state?.phase ?? null);
  return <PhoneRemoteContext.Provider value={{ ...remote, send }}>{children}</PhoneRemoteContext.Provider>;
}

export function usePhoneRemoteContext(): PhoneRemoteValue {
  const value = useContext(PhoneRemoteContext);
  if (!value) throw new Error('usePhoneRemoteContext must be used within PhoneRemoteProvider');
  return value;
}

/** Missing provider means there is no phone link. The ring still runs locally. */
export function useOptionalPhoneSendBeat(): (at: number, bpm: number) => boolean {
  const value = useContext(PhoneRemoteContext);
  const send = value?.sendBeat;
  return useCallback((at: number, bpm: number) => (send ? send(at, bpm) : false), [send]);
}
