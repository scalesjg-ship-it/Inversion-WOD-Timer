export interface KeepAwakePlayer {
  start: () => Promise<void>;
  stop: () => Promise<void>;
}

/**
 * Vega has no keep-awake API. The display stays on only while the app has an
 * audio playback session, so this holds one silent loop while any tag is active.
 */
export function createKeepAwakeController(player: KeepAwakePlayer) {
  const tags = new Set<string>();
  let playing = false;
  let pending: Promise<void> = Promise.resolve();

  const sync = () => {
    pending = pending.then(async () => {
      const shouldPlay = tags.size > 0;
      if (shouldPlay === playing) return;
      if (shouldPlay) {
        await player.start();
        playing = true;
        return;
      }
      await player.stop();
      playing = false;
    }).catch(() => {
      playing = false;
    });
    return pending;
  };

  return {
    tags: () => [...tags],
    playing: () => playing,
    async activate(tag = 'default') {
      tags.add(tag);
      await sync();
    },
    async deactivate(tag = 'default') {
      tags.delete(tag);
      await sync();
    },
  };
}
