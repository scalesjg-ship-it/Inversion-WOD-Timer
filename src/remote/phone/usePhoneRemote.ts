import Constants from 'expo-constants';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';

import { connectLanSocket } from '../lan/phoneSocket';
import type { RemotePairTarget } from '../pairLink';
import type { RemoteCommandName } from '../protocol';
import { relayConfigFromExtra } from '../relay/config';
import { systemRandomBytes } from '../relay/random';
import { connectRealtime } from '../relay/realtime';

import { PhoneRemote, type PhoneRemoteSnapshot } from './client';
import { clearPhoneTvs, loadPhoneTvs, savePhoneTvs } from './storage';

const INITIAL: PhoneRemoteSnapshot = {
  status: 'unpaired',
  via: null,
  message: null,
  pairing: false,
  state: null,
  presets: [],
  lastAck: null,
  tvs: [],
};

export function phoneDeviceName(os: string): string {
  return os === 'ios' ? 'iPhone' : 'Android phone';
}

/** The phone's Remote tab. One `PhoneRemote` for the life of the app, reconnecting after a restart. */
export function usePhoneRemote(enabled: boolean): {
  snapshot: PhoneRemoteSnapshot;
  ready: boolean;
  pair: (target: RemotePairTarget) => void;
  cancelPairing: () => void;
  send: (name: RemoteCommandName, presetId?: string) => boolean;
  setReps: (reps: number) => boolean;
  sendBrand: (input: { gymName: string; logo?: Uint8Array | null; mime?: 'jpeg' | 'png' }) => boolean;
  sendBeat: (at: number, bpm: number) => boolean;
  /** Forget one TV, or every TV when no id is given. */
  unpair: (pairingId?: string) => void;
} {
  const remoteRef = useRef<PhoneRemote | null>(null);
  const [snapshot, setSnapshot] = useState<PhoneRemoteSnapshot>(INITIAL);
  const [ready, setReady] = useState(false);
  const config = useMemo(() => relayConfigFromExtra(Constants.expoConfig?.extra), []);

  useEffect(() => {
    if (!enabled) return undefined;
    const remote = new PhoneRemote(
      {
        now: () => Date.now(),
        randomBytes: (count) => systemRandomBytes(count) ?? new Uint8Array(count),
        config,
        deviceName: phoneDeviceName(Platform.OS),
        open: (channel, listener) => {
          if (!config) {
            listener.closed();
            return { send: () => undefined, close: () => undefined };
          }
          return connectRealtime({ config, channel, listener });
        },
        connectLan: connectLanSocket,
        schedule: (ms, fn) => {
          const id = setTimeout(fn, ms);
          return { cancel: () => clearTimeout(id) };
        },
        save: (tvs) => {
          void savePhoneTvs(tvs).catch(() => undefined);
        },
        clear: () => {
          void clearPhoneTvs().catch(() => undefined);
        },
      },
      setSnapshot,
    );
    remoteRef.current = remote;
    let alive = true;
    void loadPhoneTvs().then((stored) => {
      if (!alive) return;
      remote.start(stored);
      setReady(true);
    });
    const sub = AppState.addEventListener('change', (next) => {
      if (next === 'active') remote.wake();
    });
    return () => {
      alive = false;
      sub.remove();
      remote.stop();
      remoteRef.current = null;
    };
  }, [config, enabled]);

  const pair = useCallback((target: RemotePairTarget) => remoteRef.current?.pair(target), []);
  const cancelPairing = useCallback(() => remoteRef.current?.cancelPairing(), []);
  const send = useCallback(
    (name: RemoteCommandName, presetId?: string) => remoteRef.current?.command(name, presetId) ?? false,
    [],
  );
  const unpair = useCallback((pairingId?: string) => remoteRef.current?.unpair(pairingId), []);
  const setReps = useCallback((reps: number) => remoteRef.current?.setReps(reps) ?? false, []);
  const sendBrand = useCallback(
    (input: { gymName: string; logo?: Uint8Array | null; mime?: 'jpeg' | 'png' }) => remoteRef.current?.sendBrand(input) ?? false,
    [],
  );
  const sendBeat = useCallback((at: number, bpm: number) => remoteRef.current?.sendBeat(at, bpm) ?? false, []);

  return { snapshot, ready, pair, cancelPairing, send, setReps, sendBrand, sendBeat, unpair };
}
