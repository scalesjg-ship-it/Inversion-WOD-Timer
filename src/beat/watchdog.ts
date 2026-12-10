/** Wait this long after a start before trying the one recovery start. */
export const ENGINE_RESTART_BACKOFF_MS = 1500;

export interface EngineWatch {
  enabled: boolean;
  appActive: boolean;
  listening: boolean;
  restarts: number;
  now: number;
  lastRestartAt: number;
}

/**
 * One recovery start per dropout. A later call while it is still stopped
 * does nothing, so a dead engine cannot restart in a loop. Hearing audio
 * again clears the count, and the next dropout may start once more.
 */
export function engineRestartDecision(input: EngineWatch): EngineWatch & { restart: boolean } {
  if (input.listening) {
    return { ...input, restart: false, restarts: 0, lastRestartAt: input.now };
  }
  if (!input.enabled || !input.appActive || input.restarts >= 1) {
    return { ...input, restart: false };
  }
  if (input.now - input.lastRestartAt < ENGINE_RESTART_BACKOFF_MS) {
    return { ...input, restart: false };
  }
  return { ...input, restart: true, restarts: input.restarts + 1, lastRestartAt: input.now };
}
