import { AudioPlayer } from '@amazon-devices/react-native-w3cmedia';
import { Image } from 'react-native';

import { stripFileScheme } from '../../src/audio/cueAssets';
import silence from '../../assets/sounds/silence.wav';

import { createKeepAwakeController } from './keepAwakeCore';

/**
 * Vega OS 2.0 has no KeepAwake API and no manifest privilege that disables the
 * screensaver. The resource manager holds the display only for an audio or
 * video playback session. This adapter loops a silent WAV through AudioPlayer
 * while a keep-awake tag is held, which is the public-API workaround that
 * keeps a gym clock on screen. It does not take media-control focus, so the
 * remote's Play/Pause still reaches the timer.
 */

type SilencePlayer = {
  initialize: () => Promise<void>;
  play: () => Promise<void> | void;
  pause: () => void;
  deinitialize?: () => Promise<void>;
  src: string;
  loop: boolean;
};

let player: SilencePlayer | null = null;

function silenceUri(): string {
  try {
    const resolved = Image.resolveAssetSource(silence);
    const uri = resolved?.uri;
    if (typeof uri === 'string' && uri.length > 0) return stripFileScheme(uri);
  } catch {
    // Fall through to the packaged raw path.
  }
  return '/pkg/assets/raw/silence.wav';
}

async function startSilence(): Promise<void> {
  try {
    if (!player) {
      const next = new AudioPlayer() as unknown as SilencePlayer;
      await next.initialize();
      next.loop = true;
      next.src = silenceUri();
      player = next;
    }
    await player.play();
  } catch {
    // A missing player should not crash the timer. The next activate retries.
    player = null;
  }
}

async function stopSilence(): Promise<void> {
  if (!player) return;
  try {
    player.pause();
  } catch {
    // Best-effort if the player never started.
  }
}

const controller = createKeepAwakeController({
  start: startSilence,
  stop: stopSilence,
});

export async function activateKeepAwakeAsync(tag?: string): Promise<void> {
  await controller.activate(tag);
}

/** The timer screen chains `.catch()` on this, so it must hand back a Promise like Expo does. */
export function deactivateKeepAwake(tag?: string): Promise<void> {
  return controller.deactivate(tag);
}

export function useKeepAwake(_tag?: string): void {
  return undefined;
}
