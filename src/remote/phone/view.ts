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

/** Row label for one paired TV. Duplicates get the last octet of the TV's address. */
export function tvDisplayName(
  tvs: readonly { pairingId: string; name?: string; lan?: string }[],
  pairingId: string,
): string {
  const index = Math.max(0, tvs.findIndex((tv) => tv.pairingId === pairingId));
  const tv = tvs.find((item) => item.pairingId === pairingId);
  const base = tv?.name?.trim() || 'TV';
  const same = tvs.filter((item) => (item.name?.trim() || 'TV') === base).length;
  if (same > 1) {
    const tail = tv?.lan?.split(':')[0]?.split('.').pop();
    return `${base} · ${tail || index + 1}`;
  }
  if (tv?.name?.trim()) return tv.name.trim();
  return `TV ${index + 1}`;
}

export function tvStatusLabel(status: 'connected' | 'connecting' | 'offline'): string {
  switch (status) {
    case 'connected':
      return 'Connected';
    case 'connecting':
      return 'Connecting';
    case 'offline':
      return 'Offline';
    default: {
      const unexpected: never = status;
      return unexpected;
    }
  }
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

export interface RemoteRoundControls {
  /** The TV's timer is AMRAP or For Time. */
  visible: boolean;
  canCount: boolean;
  canUndo: boolean;
  counted: number;
  reps: number;
  /** "Round 4 · 1:12", or "5 rounds + 12 reps" at the finish. */
  text: string | null;
  /** The TV clock finished: reps for the last partial round can be entered. */
  finished: boolean;
}

/** Round counting on the phone remote, from the TV's last state. */
export function remoteRoundControls(state: RemoteState | null, connected: boolean): RemoteRoundControls {
  const visible = Boolean(state && state.active !== false && state.canCount !== undefined);
  if (!state || !visible) {
    return { visible: false, canCount: false, canUndo: false, counted: 0, reps: 0, text: null, finished: false };
  }
  const counted = state.counted ?? 0;
  return {
    visible,
    canCount: connected && state.canCount === true && state.phase !== 'finished',
    canUndo: connected && counted > 0,
    counted,
    reps: state.reps ?? 0,
    text: state.countText ?? null,
    finished: state.phase === 'finished',
  };
}
