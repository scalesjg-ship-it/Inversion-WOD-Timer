import { mapRemoteCommand, type RemoteClock } from '../remote/commands';

import type { RemoteCommandName } from '../remote/protocol';

/**
 * What a watch command does to the clock. The watch sends the four commands in
 * WatchWire.swift; the mapping is the shared remote mapping in src/remote/commands.ts.
 * `leaveArmed` is always false: a wrist pause must not arm Back-to-exit.
 * Hardware Back still uses `backStep` in the TV screen.
 */
export type WatchClockAction = 'start' | 'pause' | 'resume' | 'reset' | 'ignore';

export type WatchClock = RemoteClock;

export interface WatchControlEffect {
  action: WatchClockAction;
  leaveArmed: false;
}

/** A decoded line can carry any remote command name. Only the four watch commands act here. */
export function mapWatchCommand(name: RemoteCommandName, clock: WatchClock): WatchClockAction {
  const action = mapRemoteCommand(name, clock);
  switch (action) {
    case 'start':
    case 'pause':
    case 'resume':
    case 'reset':
    case 'ignore':
      return action;
    default:
      return 'ignore';
  }
}

export function watchControl(name: RemoteCommandName, clock: WatchClock): WatchControlEffect {
  return { action: mapWatchCommand(name, clock), leaveArmed: false };
}
