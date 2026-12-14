import Constants from 'expo-constants';
import * as Network from 'expo-network';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { chooseLanIPv4 } from '../branding/lan/address';
import { readRouteLanAddress } from '../branding/lan/lanServer';

import { lanEndpoint } from './lan/framing';
import { startRemoteListener, type RemoteListener } from './lan/tvListener';
import { relayConfigFromExtra } from './relay/config';
import type { RemotePairing } from './relay/pairing';
import { systemRandomBytes } from './relay/random';
import { connectRealtime, type RealtimeListener } from './relay/realtime';
import { TvRelay, type RelaySnapshot, type RemoteDeviceStatus, type RemoteSource } from './relay/session';
import { clearPairings, loadPairings, savePairings } from './relay/storage';

const IDLE: RelaySnapshot = { phase: 'off', code: null, expiresAt: null, paired: false };

export interface RemoteHubValue {
  snapshot: RelaySnapshot;
  devices: RemoteDeviceStatus[];
  /** Supabase keys are in this build. Without them only the local network works. */
  configured: boolean;
  /** `ip:port` of the TV's remote port, once it is listening. */
  lanEndpoint: string | null;
  /** One-time QR token for the live code. */
  token: string | null;
  startPairing: (force?: boolean) => void;
  stopPairing: () => void;
  confirmPending: (allow: boolean) => void;
  forget: (pairingId?: string) => void;
  send: (line: string) => void;
  sendTo: (pairingId: string, line: string) => void;
  /** Look up the TV's address again, for example when the pairing page opens. */
  refreshLan: () => void;
}

/**
 * The TV's remote-control hub for the whole app session: saved pairings, the
 * Realtime relay, and the local-network port. Runs on every TV.
 */
export function useRemoteHub(enabled: boolean, onCommand: (line: string, from: RemoteSource) => void): RemoteHubValue {
  const onCommandRef = useRef(onCommand);
  const hubRef = useRef<TvRelay | null>(null);
  const listRef = useRef<RemotePairing[]>([]);
  const [snapshot, setSnapshot] = useState<RelaySnapshot>(IDLE);
  const [devices, setDevices] = useState<RemoteDeviceStatus[]>([]);
  const [token, setToken] = useState<string | null>(null);
  const [endpoint, setEndpoint] = useState<string | null>(null);
  const [lanGeneration, setLanGeneration] = useState(0);
  const config = useMemo(() => relayConfigFromExtra(Constants.expoConfig?.extra), []);

  useEffect(() => {
    onCommandRef.current = onCommand;
  }, [onCommand]);

  useEffect(() => {
    if (!enabled) return undefined;
    const persist = () => {
      void savePairings(listRef.current).catch(() => undefined);
    };
    const hub = new TvRelay(
      {
        now: () => Date.now(),
        randomBytes: (count) => systemRandomBytes(count) ?? new Uint8Array(),
        config,
        save: (pairing) => {
          listRef.current = [...listRef.current.filter((item) => item.pairingId !== pairing.pairingId), pairing];
          persist();
        },
        clear: () => {
          listRef.current = [];
          void clearPairings().catch(() => undefined);
        },
        remove: (pairingId) => {
          listRef.current = listRef.current.filter((item) => item.pairingId !== pairingId);
          persist();
        },
        open: (channel, listener: RealtimeListener) => {
          if (!config) {
            listener.closed();
            return { send: () => undefined, close: () => undefined };
          }
          return connectRealtime({ config, channel, listener });
        },
        schedule: (ms, fn) => {
          const id = setTimeout(fn, ms);
          return { cancel: () => clearTimeout(id) };
        },
      },
      (line, from) => onCommandRef.current(line, from),
      (next) => {
        setSnapshot(next);
        setToken(hubRef.current?.pairingToken() ?? null);
      },
      setDevices,
    );
    hubRef.current = hub;
    let alive = true;
    void loadPairings().then((stored) => {
      if (!alive) return;
      listRef.current = stored;
      hub.start(stored);
    });
    return () => {
      alive = false;
      hub.stop();
      hubRef.current = null;
    };
  }, [config, enabled]);

  useEffect(() => {
    if (!enabled) return undefined;
    let stopped = false;
    let listener: RemoteListener | null = null;
    void (async () => {
      try {
        const ip = await readLanAddress();
        if (stopped || !ip) return;
        const running = await startRemoteListener((peer) => {
          const hub = hubRef.current;
          if (!hub) {
            peer.close();
            return { receive: () => undefined, closed: () => undefined };
          }
          return hub.acceptLan(peer);
        });
        if (stopped) {
          running.close();
          return;
        }
        listener = running;
        setEndpoint(lanEndpoint(ip, running.port));
      } catch {
        // No TCP module on this TV, or no Wi-Fi. The relay still works.
        if (!stopped) setEndpoint(null);
      }
    })();
    return () => {
      stopped = true;
      listener?.close();
      setEndpoint(null);
    };
  }, [enabled, lanGeneration]);

  const refreshLan = useCallback(() => {
    setLanGeneration((value) => value + 1);
  }, []);

  return {
    snapshot,
    devices,
    configured: config !== null,
    lanEndpoint: endpoint,
    token,
    startPairing: (force = false) => hubRef.current?.startPairing(force),
    stopPairing: () => hubRef.current?.stopPairing(),
    confirmPending: (allow: boolean) => hubRef.current?.confirmPending(allow),
    forget: (pairingId) => hubRef.current?.forget(pairingId),
    send: (line) => hubRef.current?.send(line),
    sendTo: (pairingId, line) => hubRef.current?.sendTo(pairingId, line),
    refreshLan,
  };
}

async function readLanAddress(): Promise<string | null> {
  try {
    const reported = (await Network.getIpAddressAsync()).trim();
    const ip = chooseLanIPv4([reported]);
    if (ip) return ip;
  } catch {
    // Fall through to the route probe.
  }
  try {
    return chooseLanIPv4([await readRouteLanAddress()]);
  } catch {
    return null;
  }
}
