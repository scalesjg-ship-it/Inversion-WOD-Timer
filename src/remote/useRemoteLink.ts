import { useCallback, useEffect, useRef, useState } from 'react';

import type { SavedPreset } from '@/src/timer/presetStore';
import type { TimerConfig, TimerSnapshot } from '@/src/timer/types';
import { emitBeat } from '@/src/beat/bus';
import { beatOnReceiverClock } from '@/src/beat/clock';
import {
  displayedWatchPhase,
  logWatchLink,
  watchButtonVisible,
  watchLinkAfterPickerResult,
  watchLinkMessage,
  watchLinkPhaseFromEvent,
  watchPairOfferVisible,
  watchUnpairVisible,
  type WatchLinkPhase,
} from '@/src/watch/linkStatus';
import { eventJson, watchNative, watchPairingPath } from '@/src/watch/native';

import { decodeBase64, imageKindForCloud } from '@/src/branding/cloud/protocol';

import { adoptElapsed, commandInstant } from './clock';
import { mapRemoteCommand, type RemoteClockAction } from './commands';
import { relaySnapshotFor } from './deviceStatus';
import { buildRemoteState, watchEvents, type RemoteStateExtras } from './face';
import { remotePresetItems } from './presets';
import {
  encodeForPeer,
  encodeMessage,
  outdatedPeer,
  presetsMessage,
  readMessage,
  updateAppMessage,
  updateNotice,
  WATCH_COMMAND_NAMES,
  type RemoteCommand,
  type RemotePeer,
} from './protocol';
import { allowControlLabel } from './relay/exchange';
import type { RemoteDevice } from './relay/pairing';
import type { RelaySnapshot, RemoteDeviceStatus, RemoteSource } from './relay/session';
import { useRemoteHub } from './useRemoteHub';

/** What the open timer screen lends the remote link. */
export interface RemoteTimerBinding {
  readSnapshot: () => TimerSnapshot;
  readConfig: () => TimerConfig;
  /** Phase ink, the timer's name, and the round count, for the phone mirror. */
  readExtras?: () => { color?: string; label?: string; rounds?: RemoteStateExtras['rounds'] };
  /**
   * False when the screen did not act (for example a round tapped during the lead-in).
   * `at` is the TV clock the phone asked this action to use. Absent means now.
   */
  onAction: (action: RemoteClockAction, at?: number) => boolean | void;
  /**
   * Move the open clock onto the phone's shared session.
   * `elapsedMs` is the workout time at `at` (this TV's clock, already corrected).
   */
  onAdopt?: (elapsedMs: number, running: boolean, at: number) => boolean;
  /** Reps past the last full round, from a phone. */
  onReps?: (reps: number) => boolean;
}

/** The watch-era name. Same binding. */
export type WatchTimerBinding = RemoteTimerBinding;

interface UseRemoteLinkInput {
  /** Any TV. Phones pair with Apple TV, Android TV, and Fire TV. */
  tv: boolean;
  /** Apple TV only: the Apple Watch direct link. Other TVs pair a watch with the 6-digit relay code. */
  appleTv: boolean;
  idleSnapshot: TimerSnapshot;
  idleConfig: TimerConfig;
  /** Start a preset on the TV. Resolves false when the preset is gone. */
  onPreset: (presetId: string) => Promise<boolean>;
  loadPresets: () => Promise<SavedPreset[]>;
  /** Gym name for the phone's TV row. Omitted on a phone build. */
  tvName?: () => string;
  /** Apply a gym name or logo a paired phone sent. */
  onBrand?: (patch: { gymName?: string; logoBytes?: Uint8Array; mime?: 'jpeg' | 'png' }) => Promise<void>;
}

const WATCH_COMMANDS = new Set<string>(WATCH_COMMAND_NAMES);
/** A stopped clock does not change each second. Re-send it this often so a late joiner sees it. */
const IDLE_REPUBLISH_MS = 10_000;

type Origin = { kind: 'direct' } | { kind: 'hub'; from: RemoteSource };

export function useRemoteLink(input: UseRemoteLinkInput) {
  const liveRef = useRef<RemoteTimerBinding | null>(null);
  const idleRef = useRef({ snapshot: input.idleSnapshot, config: input.idleConfig });
  const onPresetRef = useRef(input.onPreset);
  const onBrandRef = useRef(input.onBrand);
  const loadPresetsRef = useRef(input.loadPresets);
  const logoAssembly = useRef<{
    transfer: string;
    bytes: number;
    mime: 'jpeg' | 'png';
    parts: (string | null)[];
  } | null>(null);
  const previousRef = useRef<TimerSnapshot | null>(null);
  const seqRef = useRef(0);
  const lastKeyRef = useRef('');
  const lastAtRef = useRef(0);
  const publishRef = useRef<(force?: boolean) => void>(() => {});
  const devicesRef = useRef<RemoteDeviceStatus[]>([]);
  const directReadyRef = useRef(false);
  const lanRef = useRef<string | null>(null);
  const echoRef = useRef<string | null>(null);
  const tvNameRef = useRef(input.tvName);
  const hubRef = useRef<ReturnType<typeof useRemoteHub> | null>(null);
  const codeLiveRef = useRef(false);
  const [directConnected, setDirectConnected] = useState(false);
  const [directPhase, setDirectPhase] = useState<WatchLinkPhase>('idle');
  const [requestedFor, setCodeFor] = useState<RemoteDevice | null>(null);

  useEffect(() => {
    onPresetRef.current = input.onPreset;
    onBrandRef.current = input.onBrand;
    loadPresetsRef.current = input.loadPresets;
    tvNameRef.current = input.tvName;
  }, [input.onBrand, input.onPreset, input.loadPresets, input.tvName]);

  const nextSeq = useCallback(() => {
    seqRef.current += 1;
    return seqRef.current;
  }, []);

  /** The clock as the remote sees it, with sequence 0. The caller numbers it when it sends. */
  const readState = useCallback(() => {
    const live = liveRef.current;
    const snapshot = live ? live.readSnapshot() : idleRef.current.snapshot;
    const config = live ? live.readConfig() : idleRef.current.config;
    const extras = live?.readExtras?.() ?? {};
    const elapsed = snapshot.totalElapsedMs;
    const state = buildRemoteState(snapshot, config, 0, {
      active: live !== null,
      color: extras.color,
      label: extras.label,
      lan: lanRef.current,
      rounds: extras.rounds,
      elapsedMs: Number.isFinite(elapsed) ? elapsed : undefined,
      wall: Date.now(),
      echo: echoRef.current ?? undefined,
      sync: true,
      tvName: tvNameRef.current?.(),
    });
    return { snapshot, state };
  }, []);

  const stateLine = useCallback(
    (peerVersion = 1) => {
      const { state } = readState();
      return encodeForPeer({ ...state, seq: nextSeq() }, peerVersion);
    },
    [nextSeq, readState],
  );

  /** Hub controllers that should get a line now. A watch on the direct link skips the relay. */
  const hubTargets = useCallback(
    () =>
      devicesRef.current
        .filter((item) => !(item.device === 'watch' && directReadyRef.current))
        .map((item) => item.pairingId),
    [],
  );

  const sendPresets = useCallback(async (pairingId: string) => {
    let saved: SavedPreset[] = [];
    try {
      saved = await loadPresetsRef.current();
    } catch {
      saved = [];
    }
    hubRef.current?.sendTo(pairingId, encodeMessage(presetsMessage(nextSeq(), remotePresetItems(saved))));
  }, [nextSeq]);

  const [commandNotice, setCommandNotice] = useState<string | null>(null);
  const directProtoRef = useRef(1);

  const handleCommand = useCallback(
    (line: string, origin: Origin) => {
      const read = readMessage(line);
      if (!read.ok) {
        if (read.reason === 'version') {
          const other: RemotePeer = origin.kind === 'direct' || origin.from.device === 'watch' ? 'watch' : 'phone';
          const device = outdatedPeer(read.version, 'tv', other);
          setCommandNotice(updateAppMessage(device));
          const notice = encodeMessage(updateNotice(device));
          if (origin.kind === 'direct') watchNative()?.send(notice);
          else hubRef.current?.sendTo(origin.from.pairingId, notice);
        }
        return;
      }
      const message = read.message;
      if (message.v >= 2 && origin.kind === 'direct') directProtoRef.current = message.v;
      if (message?.type === 'beat') {
        if (origin.kind === 'hub' && origin.from.device === 'phone') {
          emitBeat({ origin: 'remote', t: beatOnReceiverClock(message.t, Date.now()), bpm: message.bpm });
        }
        return;
      }
      // Clock samples. An older phone never sends these. A watch never does either.
      if (message?.type === 'ping') {
        if (origin.kind === 'hub') {
          const recv = Date.now();
          hubRef.current?.sendTo(
            origin.from.pairingId,
            encodeMessage({ v: 1, type: 'pong', id: message.id, echo: message.t, recv, t: Date.now() }),
          );
        }
        return;
      }
      if (message?.type === 'pong') return;
      if (message.type !== 'command') return;
      const reply = (ok: boolean, action: 'ignore' | Exclude<RemoteCommand['name'], 'unknown'>) => {
        const ack = encodeMessage({ v: 1, type: 'ack', id: message.id, ok, action });
        if (origin.kind === 'direct') watchNative()?.send(ack);
        else hubRef.current?.sendTo(origin.from.pairingId, ack);
      };
      if (message.name === 'unknown') {
        reply(false, 'ignore');
        return;
      }
      // An Apple Watch can only ask for its four commands, on either link.
      const fromWatch = origin.kind === 'direct' || origin.from.device === 'watch';
      if (fromWatch && !WATCH_COMMANDS.has(message.name)) {
        reply(false, 'ignore');
        return;
      }
      if (message.name === 'sync') {
        reply(true, 'sync');
        if (origin.kind === 'hub') {
          const proto = devicesRef.current.find((item) => item.pairingId === origin.from.pairingId)?.proto ?? 1;
          hubRef.current?.sendTo(origin.from.pairingId, stateLine(proto));
          void sendPresets(origin.from.pairingId);
        }
        return;
      }
      if (message.name === 'preset') {
        const presetId = message.presetId ?? '';
        void onPresetRef.current(presetId).then(
          (ok) => reply(ok, ok ? 'preset' : 'ignore'),
          () => reply(false, 'ignore'),
        );
        return;
      }
      if (message.name === 'setBrand') {
        const gymName = message.gymName ?? '';
        const apply = onBrandRef.current;
        if (!apply || !gymName) {
          reply(false, 'ignore');
          return;
        }
        void apply({ gymName }).then(
          () => reply(true, 'setBrand'),
          () => reply(false, 'ignore'),
        );
        return;
      }
      if (message.name === 'logoBegin') {
        if (!message.transfer || message.chunks == null || message.bytes == null || !message.mime) {
          reply(false, 'ignore');
          return;
        }
        logoAssembly.current = {
          transfer: message.transfer,
          bytes: message.bytes,
          mime: message.mime,
          parts: Array.from({ length: message.chunks }, () => null),
        };
        reply(true, 'logoBegin');
        return;
      }
      if (message.name === 'logoChunk') {
        const assembly = logoAssembly.current;
        if (!assembly || assembly.transfer !== message.transfer || message.index == null || !message.data) {
          reply(false, 'ignore');
          return;
        }
        if (message.index < 0 || message.index >= assembly.parts.length) {
          reply(false, 'ignore');
          return;
        }
        assembly.parts[message.index] = message.data;
        reply(true, 'logoChunk');
        return;
      }
      if (message.name === 'logoEnd') {
        const assembly = logoAssembly.current;
        logoAssembly.current = null;
        const apply = onBrandRef.current;
        if (!assembly || assembly.transfer !== message.transfer || !apply || assembly.parts.some((part) => part == null)) {
          reply(false, 'ignore');
          return;
        }
        const decoded = decodeBase64(assembly.parts.join(''));
        const kind = decoded ? imageKindForCloud(decoded) : null;
        if (!decoded || decoded.byteLength !== assembly.bytes || kind !== assembly.mime) {
          reply(false, 'ignore');
          return;
        }
        void apply({ logoBytes: decoded, mime: kind }).then(
          () => reply(true, 'logoEnd'),
          () => reply(false, 'ignore'),
        );
        return;
      }
      if (message.name === 'adopt') {
        const now = Date.now();
        const anchor = message.at ?? now;
        const running = message.running === true && message.paused !== true;
        const elapsed = adoptElapsed(message.elapsedMs ?? 0, anchor, now, running);
        const adopter = liveRef.current;
        if (!adopter?.onAdopt) {
          reply(false, 'ignore');
          return;
        }
        const adopted = adopter.onAdopt(elapsed, running, now) !== false;
        if (adopted) echoRef.current = message.id;
        reply(adopted, adopted ? 'adopt' : 'ignore');
        publishRef.current(true);
        return;
      }
      const live = liveRef.current;
      if (!live) {
        reply(false, 'ignore');
        return;
      }
      if (message.name === 'setReps') {
        const ok = live.onReps?.(message.reps ?? 0) ?? false;
        reply(ok, ok ? 'setReps' : 'ignore');
        publishRef.current(true);
        return;
      }
      const snapshot = live.readSnapshot();
      const action = mapRemoteCommand(message.name, snapshot);
      // `at` is optional. The watch and an older phone omit it, and the clock
      // then moves at the moment this TV reads the line, as it always has.
      const wall = commandInstant(message.at, Date.now());
      const acted = action === 'ignore' ? false : live.onAction(action, wall) !== false;
      if (acted) echoRef.current = message.id;
      reply(acted, acted ? action : 'ignore');
      publishRef.current(true);
    },
    [sendPresets, stateLine],
  );

  const hub = useRemoteHub(input.tv, (line, from) => handleCommand(line, { kind: 'hub', from }));
  useEffect(() => {
    hubRef.current = hub;
  });

  useEffect(() => {
    devicesRef.current = hub.devices;
  }, [hub.devices]);

  useEffect(() => {
    lanRef.current = hub.lanEndpoint;
  }, [hub.lanEndpoint]);

  // Publishing: every second while the clock runs, on any change, and every
  // ten seconds while it is stopped.
  useEffect(() => {
    if (!input.tv) return undefined;
    const native = input.appleTv ? watchNative() : null;
    const publish = (force = false) => {
      const { snapshot, state } = readState();
      const key = JSON.stringify(state);
      const now = Date.now();
      const due = force || snapshot.running || key !== lastKeyRef.current || now - lastAtRef.current >= IDLE_REPUBLISH_MS;
      if (!due) return;
      lastKeyRef.current = key;
      lastAtRef.current = now;
      const stamped = { ...state, seq: nextSeq() };
      native?.send(encodeForPeer(stamped, directProtoRef.current));
      const targets = hubTargets();
      for (const id of targets) {
        const proto = devicesRef.current.find((item) => item.pairingId === id)?.proto ?? 1;
        hubRef.current?.sendTo(id, encodeForPeer(stamped, proto));
      }
      for (const event of watchEvents(previousRef.current, snapshot, nextSeq())) {
        const eventLine = encodeMessage(event);
        native?.send(eventLine);
        for (const id of targets) {
          const proto = devicesRef.current.find((item) => item.pairingId === id)?.proto ?? 1;
          hubRef.current?.sendTo(id, encodeForPeer(event, proto));
        }
      }
      previousRef.current = snapshot;
    };
    publishRef.current = publish;
    publish(true);
    const id = setInterval(() => publish(false), 1000);
    return () => {
      clearInterval(id);
      publishRef.current = () => {};
      previousRef.current = null;
    };
  }, [hubTargets, input.appleTv, input.tv, nextSeq, readState]);

  // A controller that just connected gets the clock now, not on the next tick.
  const connectedKey = hub.devices
    .filter((item) => item.connected)
    .map((item) => `${item.pairingId}:${item.via}`)
    .join(',');
  useEffect(() => {
    if (!input.tv || connectedKey.length === 0) return;
    publishRef.current(true);
  }, [connectedKey, input.tv]);

  // Apple Watch direct link (Apple TV 4K, DeviceDiscoveryUI).
  useEffect(() => {
    if (!input.appleTv) return undefined;
    const native = watchNative();
    native?.start();
    const commandSub = native?.addListener('command', (payload) => {
      handleCommand(eventJson(payload), { kind: 'direct' });
    });
    const linkSub = native?.addListener('link', (payload) => {
      const raw = eventJson(payload);
      const next = watchLinkPhaseFromEvent(raw);
      logWatchLink(next ?? 'idle', `event ${raw || 'empty'}`);
      if (!next) return;
      if (next === 'pairing' && !devicesRef.current.some((item) => item.device === 'watch')) {
        // Same rule as a soft startCode: keep a live code, and a paired phone does not block this.
        setCodeFor('watch');
        if (!codeLiveRef.current) hubRef.current?.startPairing(true);
      }
      directReadyRef.current = next === 'connected';
      setDirectPhase(next);
      setDirectConnected(next === 'connected');
      if (next === 'connected') publishRef.current(true);
    });
    return () => {
      commandSub?.remove();
      linkSub?.remove();
      native?.stop();
      directReadyRef.current = false;
      setDirectConnected(false);
      setDirectPhase('idle');
    };
  }, [handleCommand, input.appleTv]);

  // Who the code on screen is for. It means nothing once the code is gone.
  const codeFor = hub.snapshot.code ? requestedFor : null;

  useEffect(() => {
    codeLiveRef.current = hub.snapshot.code !== null;
  }, [hub.snapshot.code]);

  /**
   * `force` always shows a fresh code. A soft request (the watch link asking
   * for the code fallback) keeps a live code, and does nothing when a
   * controller of that kind is already paired. A paired phone must not stop
   * a watch from getting a code, so this check is per device, not the hub's.
   */
  const startCode = useCallback((device: RemoteDevice, force: boolean) => {
    if (!force && devicesRef.current.some((item) => item.device === device)) return;
    setCodeFor(device);
    if (!force && codeLiveRef.current) return;
    hubRef.current?.startPairing(true);
  }, []);

  const presentPicker = useCallback(() => {
    if (!input.tv) return;
    // Vega, Fire TV, and Android TV have no DeviceDiscoveryUI. Skip the native
    // picker so a missing module cannot crash, and show the 6-digit relay code.
    if (watchPairingPath(input.appleTv) === 'relay-code') {
      startCode('watch', true);
      return;
    }
    if (directPhase === 'pairing' || (codeFor === 'watch' && hub.snapshot.code)) {
      startCode('watch', true);
      return;
    }
    const native = watchNative();
    if (!native) {
      logWatchLink('unavailable', 'module missing');
      directReadyRef.current = false;
      setDirectPhase('unavailable');
      setDirectConnected(false);
      return;
    }
    logWatchLink('looking', 'presentPicker');
    setDirectPhase('looking');
    void native
      .presentPicker()
      .then((opened) => {
        const next = watchLinkAfterPickerResult('looking', opened);
        logWatchLink(next, `presentPicker returned ${opened}`);
        if (!opened) startCode('watch', false);
        setDirectPhase((current) => (current === 'connected' ? current : next));
        if (!opened) setDirectConnected(false);
      })
      .catch(() => {
        logWatchLink('unavailable', 'presentPicker rejected');
        directReadyRef.current = false;
        setDirectPhase((current) => (current === 'looking' || current === 'idle' ? 'unavailable' : current));
        setDirectConnected(false);
      });
  }, [codeFor, directPhase, hub.snapshot.code, input.appleTv, input.tv, startCode]);

  const watchRelay: RelaySnapshot = relaySnapshotFor('watch', hub.snapshot, hub.devices, codeFor, hub.configured);
  const phase = displayedWatchPhase(directPhase, watchRelay);
  const watchJoining = hub.snapshot.phase === 'joining' && codeFor === null && hub.devices.some((item) => item.device === 'watch' && !item.connected);
  const watches = hub.devices.filter((item) => item.device === 'watch');
  const phones = hub.devices.filter((item) => item.device === 'phone');
  const protocolNotice = commandNotice ?? hub.snapshot.notice ?? null;

  return {
    // Apple Watch pane
    connected: directConnected || watches.some((item) => item.connected),
    phase,
    protocolNotice,
    message: protocolNotice ?? (watchJoining ? 'Connecting to Apple Watch…' : watchLinkMessage(phase, hub.configured)),
    watchControlVisible: watchButtonVisible(phase),
    pairingCode: watchRelay.code,
    offerPairCode: watchPairOfferVisible(phase, watchRelay.paired),
    offerUnpair: watchUnpairVisible(watchRelay.paired),
    presentPicker,
    pairWithCode: () => startCode('watch', true),
    unpair: () => {
      for (const watch of watches) hubRef.current?.forget(watch.pairingId);
    },
    // Phone pane
    phones,
    phoneCode: codeFor === 'phone' ? hub.snapshot.code : null,
    phoneCodeExpiresAt: codeFor === 'phone' ? hub.snapshot.expiresAt : null,
    phoneToken: codeFor === 'phone' ? hub.token : null,
    lanEndpoint: hub.lanEndpoint,
    relayConfigured: hub.configured,
    pairPhone: () => {
      hubRef.current?.refreshLan();
      startCode('phone', true);
    },
    stopPhonePairing: () => {
      // The Remote page shows the phone code and the watch code. Leaving it
      // ends whichever handshake is up, so a watch code is not reissued forever.
      hubRef.current?.stopPairing();
    },
    pendingLabel: hub.snapshot.pending
      ? allowControlLabel(
          hub.snapshot.pending.name ?? (hub.snapshot.pending.device === 'phone' ? 'this phone' : 'this Apple Watch'),
          hub.snapshot.pending.sas,
        )
      : null,
    allowPairing: () => hubRef.current?.confirmPending(true),
    denyPairing: () => hubRef.current?.confirmPending(false),
    unpairDevice: (pairingId: string) => hubRef.current?.forget(pairingId),
    // Timer screen
    bindTimer: (live: RemoteTimerBinding | null) => {
      liveRef.current = live;
      previousRef.current = live ? live.readSnapshot() : null;
    },
    publishNow: () => publishRef.current(true),
  };
}
