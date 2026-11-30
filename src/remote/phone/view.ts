import type { RemoteCommandName, RemoteState } from '../protocol';

import type { PhoneRemoteSnapshot } from './client';

export interface RemoteControls {
  /** A timer is open on the TV. Without one, only presets do anything. */
  active: boolean;
  primary: { command: 'start' | 'pause' | 'resume'; label: string } | null;
  canSeek: boolean;
  canStep: boolean;
  canReset: boolean;
}

const PRIMARY_LABEL: Record<'start' | 'pause' | 'resume', string> = {
  start: 'Start',
  pause: 'Pause',
  resume: 'Resume',
};

/** Which buttons are live, from the TV's last state. Anything unknown is disabled. */
export function remoteControls(state: RemoteState | null, connected: boolean): RemoteControls {
  if (!state || !connected) return { active: false, primary: null, canSeek: false, canStep: false, canReset: false };
  const active = state.active !== false;
  return {
    active,
    primary: active ? { command: state.primary, label: PRIMARY_LABEL[state.primary] } : null,
    canSeek: active && state.canSeek === true,
    canStep: active && state.canStep === true,
    canReset: active && state.canReset,
  };
}

export function connectionLabel(snapshot: Pick<PhoneRemoteSnapshot, 'status' | 'via'>): string {
  switch (snapshot.status) {
    case 'connected':
      return snapshot.via === 'lan' ? 'Connected on Wi-Fi' : 'Connected over the internet';
    case 'connecting':
      return 'Connecting to the TV…';
    case 'pairing':
      return 'Pairing…';
    case 'offline':
      return 'Not connected';
    case 'unpaired':
      return 'Not paired';
    default: {
      const unexpected: never = snapshot.status;
      return unexpected;
    }
  }
}

/** Commands that change a running clock ask first when a timer is going, so a mis-tap does not wreck a round. */
export function needsConfirm(command: RemoteCommandName, state: RemoteState | null): boolean {
  if (command === 'reset') return true;
  if (command === 'preset') return state?.active === true && (state.running || state.paused);
  return false;
}
