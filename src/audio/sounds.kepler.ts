import { AudioPlayer } from '@amazon-devices/react-native-w3cmedia';
import { Image } from 'react-native';

import { ciSilentCues } from '@/src/audio/ciSilence';
import { packagedCuePath, stripFileScheme } from '@/src/audio/cueAssets';
import { soundsForCues, type Cue, type SoundName } from '@/src/timer/engine';
import bell from '../../assets/sounds/bell.wav';
import one from '../../assets/sounds/one.wav';
import part from '../../assets/sounds/part.wav';
import start from '../../assets/sounds/start.wav';
import three from '../../assets/sounds/three.wav';
import tick from '../../assets/sounds/tick.wav';
import two from '../../assets/sounds/two.wav';
import warning from '../../assets/sounds/warning.wav';

/**
 * Vega cue playback. expo-audio has no Vega port, so each bundled WAV is
 * played with the W3C AudioPlayer. Packaged copies live at
 * `/pkg/assets/raw/<file>` and are also copied into the Metro bundle.
 *
 * Keep-awake is a separate silent loop in the Vega expo-keep-awake shim.
 * Cue playback stays on these players so a beep does not own the screensaver hold.
 */

const sources: Record<SoundName, number> = {
  tick,
  warning,
  start,
  bell,
  three,
  two,
  one,
  part,
};

type CuePlayer = {
  initialize: () => Promise<void>;
  play: () => Promise<void> | void;
  pause: () => void;
  src: string;
  currentTime: number;
  volume: number;
};

const players = new Map<SoundName, CuePlayer>();
const ready = new Map<SoundName, Promise<CuePlayer>>();

export function cuePlaybackUri(name: SoundName): string {
  try {
    const resolved = Image.resolveAssetSource(sources[name]);
    const uri = resolved?.uri;
    if (typeof uri === 'string' && uri.length > 0) return stripFileScheme(uri);
  } catch {
    // Fall through to the packaged raw path.
  }
  return packagedCuePath(name);
}

async function playerFor(name: SoundName): Promise<CuePlayer> {
  const existing = ready.get(name);
  if (existing) return existing;
  const pending = (async () => {
    const player = new AudioPlayer() as unknown as CuePlayer;
    await player.initialize();
    player.volume = 1;
    player.src = cuePlaybackUri(name);
    players.set(name, player);
    return player;
  })();
  ready.set(name, pending);
  try {
    return await pending;
  } catch (error) {
    ready.delete(name);
    throw error;
  }
}

/** Vega W3C players do not switch a shared recording session, so this is a no-op. */
export function resetCueAudioMode(): void {
  // No expo-audio session mode to reset on Vega.
}

/** Call from a press handler so later timer cues can start. */
export function unlockAudio(): void {
  if (ciSilentCues()) return;
  void playerFor('tick').catch(() => undefined);
}

/** Pause cuts off a word that has already started. */
export function stopSounds(): void {
  for (const player of players.values()) {
    try {
      player.pause();
    } catch {
      // Stopping is best-effort if a player was never started.
    }
  }
}

export async function playSound(name: SoundName): Promise<void> {
  if (ciSilentCues()) return;

  try {
    const player = await playerFor(name);
    player.volume = 1;
    try {
      player.currentTime = 0;
    } catch {
      // Some players reject a seek before the first play. Playback still starts.
    }
    await player.play();
  } catch {
    // A missing speaker should not stop the clock.
  }
}

export async function playCueBatch(cues: Cue[]): Promise<void> {
  const sounds = soundsForCues(cues);
  for (const sound of sounds) {
    await playSound(sound);
  }
}
