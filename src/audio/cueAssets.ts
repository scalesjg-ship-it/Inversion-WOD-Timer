import { CUE_SOUND_FILE } from './cueFiles';
import type { SoundName } from '@/src/timer/types';

/** Packaged raw asset path. Vega's AudioPlayer opens a plain path, not a file URL. */
export function packagedCuePath(name: SoundName): string {
  return `/pkg/assets/raw/${CUE_SOUND_FILE[name]}`;
}

/** AudioPlayer rejects a `file://` URL. Strip the scheme when Metro resolved one. */
export function stripFileScheme(uri: string): string {
  return uri.replace(/^file:\/\//, '');
}
