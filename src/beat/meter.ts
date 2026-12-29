import { PermissionsAndroid, Platform } from 'react-native';

import { resetCueAudioMode } from '../audio/sounds';

import { METER_POLL_MS } from './clock';
import type { BeatPermission } from './source';

export interface MeterReading {
  listening: boolean;
  permission: BeatPermission;
  detail: string;
}

interface NativeMeter {
  describe: () => string;
  begin: (ask: boolean) => Promise<string> | string;
  stop: () => void;
  level: () => number;
}

const IDLE: MeterReading = { listening: false, permission: 'unknown', detail: 'idle' };

let native: NativeMeter | null | undefined;
let nativeOverride: NativeMeter | null | undefined;

/** Unit tests supply a fake module. Production leaves this unset. */
export function useMeterNativeForTests(next: NativeMeter | null | undefined): void {
  native = next;
  nativeOverride = next;
}

let webStream: MediaStream | null = null;
let webTimer: ReturnType<typeof setInterval> | null = null;
let webLevel = 0;
const levelListeners = new Set<(level: number) => void>();
let poll: ReturnType<typeof setInterval> | null = null;

function parseReading(raw: string | null | undefined): MeterReading {
  if (!raw) return IDLE;
  try {
    const parsed = JSON.parse(raw) as { listening?: unknown; permission?: unknown; detail?: unknown };
    const permission = parsed.permission;
    const named: BeatPermission =
      permission === 'granted' || permission === 'denied' || permission === 'unavailable' || permission === 'unknown'
        ? permission
        : 'unknown';
    return {
      listening: parsed.listening === true,
      permission: named,
      detail: typeof parsed.detail === 'string' ? parsed.detail : 'idle',
    };
  } catch {
    return IDLE;
  }
}

/**
 * The native module is absent in unit tests and in a binary that has not
 * linked it yet. Load it at call time so a missing module cannot crash the app.
 */
function loadNative(): NativeMeter | null {
  if (nativeOverride !== undefined) return nativeOverride;
  if (native !== undefined) return native;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const expo = require('expo') as { requireOptionalNativeModule?: (name: string) => NativeMeter | null };
    native = expo.requireOptionalNativeModule?.('BeatMeter') ?? null;
  } catch {
    native = null;
  }
  return native;
}

function publish(level: number) {
  const next = Number.isFinite(level) ? Math.max(0, Math.min(1, level)) : 0;
  for (const listener of levelListeners) listener(next);
}

function startPoll() {
  if (poll) return;
  poll = setInterval(() => {
    const current = loadNative();
    const level = current ? current.level() : webLevel;
    publish(level);
  }, METER_POLL_MS);
}

function stopPoll() {
  if (!poll) return;
  clearInterval(poll);
  poll = null;
}

async function askAndroid(): Promise<BeatPermission> {
  if (Platform.OS !== 'android') return 'unknown';
  try {
    const result = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.RECORD_AUDIO, {
      title: 'Beat ring',
      message: 'Anthem Gym Timer listens for the beat of music playing in the gym. Audio is not recorded or saved.',
      buttonPositive: 'Allow',
      buttonNegative: "Don't allow",
    });
    if (result === PermissionsAndroid.RESULTS.GRANTED) return 'granted';
    return 'denied';
  } catch {
    return 'denied';
  }
}

function stopWeb() {
  if (webTimer) {
    clearInterval(webTimer);
    webTimer = null;
  }
  webStream?.getTracks().forEach((track) => track.stop());
  webStream = null;
  webLevel = 0;
}

async function beginWeb(ask: boolean): Promise<MeterReading> {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
    return { listening: false, permission: 'unavailable', detail: 'no-mic' };
  }
  if (!ask) {
    const query = navigator.permissions?.query?.bind(navigator.permissions);
    if (!query) return { listening: false, permission: 'unknown', detail: 'needs-permission' };
    try {
      const status = await query({ name: 'microphone' as PermissionName });
      if (status.state !== 'granted') {
        return { listening: false, permission: status.state === 'denied' ? 'denied' : 'unknown', detail: 'needs-permission' };
      }
    } catch {
      return { listening: false, permission: 'unknown', detail: 'needs-permission' };
    }
  }
  try {
    stopWeb();
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
      video: false,
    });
    const audioContext = new AudioContext();
    const source = audioContext.createMediaStreamSource(stream);
    const analyser = audioContext.createAnalyser();
    analyser.fftSize = 1024;
    source.connect(analyser);
    const samples = new Float32Array(analyser.fftSize);
    webStream = stream;
    webTimer = setInterval(() => {
      analyser.getFloatTimeDomainData(samples);
      let sum = 0;
      for (const sample of samples) sum += sample * sample;
      webLevel = Math.min(1, Math.sqrt(sum / samples.length) * 4);
    }, METER_POLL_MS);
    startPoll();
    return { listening: true, permission: 'granted', detail: 'listening' };
  } catch {
    stopWeb();
    return { listening: false, permission: 'denied', detail: 'denied' };
  }
}

let meterTicket = 0;
let meterDesired = false;

function releaseMeter(): void {
  stopPoll();
  stopWeb();
  try {
    loadNative()?.stop();
  } catch {
    // The module is already gone.
  }
}

/** Start listening. `ask` prompts. A launch with the ring already on passes false. */
export async function beginMeter(ask: boolean): Promise<MeterReading> {
  meterDesired = true;
  const mine = ++meterTicket;
  const reading = await openMeter(ask);
  // stop() during the await must not leave the engine running or polling.
  if (!meterDesired || mine !== meterTicket) {
    if (!meterDesired) releaseMeter();
    return { listening: false, permission: reading.permission, detail: 'stopped' };
  }
  if (reading.listening) startPoll();
  return reading;
}

async function openMeter(ask: boolean): Promise<MeterReading> {
  if (Platform.OS === 'web') return beginWeb(ask);
  if (ask && Platform.OS === 'android') {
    const permission = await askAndroid();
    if (permission !== 'granted') return { listening: false, permission, detail: 'denied' };
  }
  const current = loadNative();
  if (!current) return { listening: false, permission: 'unavailable', detail: 'no-module' };
  try {
    return parseReading(await current.begin(ask && Platform.OS === 'ios'));
  } catch {
    return { listening: false, permission: 'unavailable', detail: 'failed' };
  }
}

export async function describeMeter(): Promise<MeterReading> {
  if (Platform.OS === 'web') {
    return webStream ? { listening: true, permission: 'granted', detail: 'listening' } : IDLE;
  }
  const current = loadNative();
  if (!current) return { listening: false, permission: 'unavailable', detail: 'no-module' };
  try {
    return parseReading(current.describe());
  } catch {
    return { listening: false, permission: 'unavailable', detail: 'failed' };
  }
}

export function stopMeter(): void {
  meterDesired = false;
  meterTicket += 1;
  resetCueAudioMode();
  releaseMeter();
}

export function subscribeLevels(listener: (level: number) => void): () => void {
  levelListeners.add(listener);
  return () => {
    levelListeners.delete(listener);
  };
}
