/**
 * Where a beat can come from. Audio never leaves the device that hears it.
 * A phone may forward the timing of a beat (a timestamp and a tempo) to a TV.
 */

export interface BeatPlatform {
  os: string;
  tv: boolean;
  /** Amazon Fire TV, from the build flag or the device manufacturer. */
  fireTv: boolean;
}

export type BeatListenKind = 'device-mic' | 'tvos-external-mic' | 'none';

export interface BeatListenPlan {
  /** Ask for a microphone only after Beat ring is turned on. */
  listen: boolean;
  kind: BeatListenKind;
  /** Shown when the ring is on and this device is not hearing music. */
  fallback: string;
}

/**
 * Apple TV has no built-in mic. tvOS 17 can use a Continuity Microphone
 * (a nearby trusted iPhone or iPad) or a paired Bluetooth headset, on
 * Apple TV 4K (2nd generation) or later.
 *
 * Fire TV does not grant third-party apps RECORD_AUDIO, and the remote's
 * microphone button cannot be taken over.
 *
 * Android TV's remote mic is a system voice path. It is not a microphone
 * this app can rely on, so Android TV does not listen.
 */
export function beatListenPlan(platform: BeatPlatform): BeatListenPlan {
  if (platform.os === 'kepler') {
    return {
      listen: false,
      kind: 'none',
      fallback: 'No microphone, use tap tempo.',
    };
  }
  if (platform.fireTv) {
    return {
      listen: false,
      kind: 'none',
      fallback: 'Fire TV can’t use a microphone. Use tap tempo, or turn Beat ring on for a paired phone.',
    };
  }
  if (platform.os === 'ios' && platform.tv) {
    return {
      listen: true,
      kind: 'tvos-external-mic',
      fallback:
        'Connect your phone and turn Beat ring on there. No beats are arriving yet. A Continuity Microphone, a paired Bluetooth headset, or tap tempo also works.',
    };
  }
  if (platform.os === 'android' && platform.tv) {
    return {
      listen: false,
      kind: 'none',
      fallback: 'This TV can’t use a microphone. Use tap tempo, or turn Beat ring on for a paired phone.',
    };
  }
  if (platform.os === 'ios' || platform.os === 'android' || platform.os === 'web') {
    return {
      listen: true,
      kind: 'device-mic',
      fallback: 'The microphone is off. Use tap tempo, or allow the microphone for Beat ring.',
    };
  }
  return {
    listen: false,
    kind: 'none',
    fallback: 'No microphone on this device. Use tap tempo.',
  };
}

export type BeatPermission = 'unknown' | 'granted' | 'denied' | 'unavailable';
export type BeatSourceName = 'mic' | 'remote' | 'manual' | 'idle';

export function beatStatusLine(input: {
  enabled: boolean;
  plan: BeatListenPlan;
  permission: BeatPermission;
  listening: boolean;
  source: BeatSourceName;
  bpm: number;
}): string {
  if (!input.enabled) return 'Off. The clock stays as it is.';
  if (input.source === 'mic' && input.listening) {
    const tempo = input.bpm > 0 ? ` · ${input.bpm} BPM` : '';
    return input.plan.kind === 'tvos-external-mic'
      ? `Listening through the connected microphone${tempo}.`
      : `Listening to the room${tempo}.`;
  }
  if (input.source === 'remote') {
    const tempo = input.bpm > 0 ? ` · ${input.bpm} BPM` : '';
    return `Following a paired phone${tempo}.`;
  }
  if (input.source === 'manual' && input.bpm > 0) return `Tap tempo · ${input.bpm} BPM.`;
  if (!input.plan.listen) return input.plan.fallback;
  if (input.permission === 'denied') return 'Microphone blocked. Allow it in Settings, or use tap tempo.';
  if (input.permission === 'unavailable') return input.plan.fallback;
  if (input.plan.kind === 'tvos-external-mic') return input.plan.fallback;
  return 'Waiting for music. Tap tempo if the room is quiet.';
}
