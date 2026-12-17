import { describe, expect, it } from 'vitest';

import {
  RESET_CONFIRM,
  backStep,
  focusAfterResetPrompt,
  nextDialogFocus,
  nextRunningFocus,
  preferredTransportRole,
  resetConfirmResult,
  showsOnScreenBack,
  showsTimerScreenBack,
  transportPress,
  tvTransportButtons,
} from './timerTransport';

const running = { phase: 'work' as const, running: true, paused: false };

describe('TV transport buttons', () => {
  it('starts on Pause, with Reset beside it, for a running countdown clock', () => {
    const buttons = tvTransportButtons({ ...running, mode: 'amrap' });
    expect(buttons.map((button) => button.label)).toEqual(['Pause', 'Reset']);
    expect(preferredTransportRole(buttons)).toBe('primary');
    expect(buttons[0].testID).toBe('timer-pause');
  });

  it('keeps Finish and Reset on a For Time clock, including while it is paused', () => {
    expect(tvTransportButtons({ ...running, mode: 'forTime' }).map((button) => button.label)).toEqual([
      'Pause',
      'Finish',
      'Reset',
    ]);
    expect(
      tvTransportButtons({ phase: 'work', running: false, paused: true, mode: 'forTime' }).map((button) => button.label),
    ).toEqual(['Resume', 'Finish', 'Reset']);
    expect(tvTransportButtons({ ...running, mode: 'forTime' }).find((button) => button.role === 'stop')?.testID).toBe(
      'timer-finish',
    );
  });

  it('offers Resume for a paused round clock and Go again when the clock is finished', () => {
    expect(
      tvTransportButtons({ phase: 'rest', running: false, paused: true, mode: 'intervals' }).map((button) => button.label),
    ).toEqual(['Resume', 'Reset']);
    expect(
      tvTransportButtons({ phase: 'finished', running: false, paused: false, mode: 'intervals' }).map(
        (button) => button.label,
      ),
    ).toEqual(['Go again', 'Reset']);
    expect(
      tvTransportButtons({ phase: 'idle', running: false, paused: false, mode: 'countdown' }).map(
        (button) => button.label,
      ),
    ).toEqual(['Start']);
  });

  it('pauses only from the primary button, and Reset asks on the first press', () => {
    const runningWork = { running: true, phase: 'work' as const };
    expect(transportPress('primary', runningWork)).toBe('pause');
    expect(transportPress('stop', runningWork)).toBe('finish');
    expect(transportPress('reset', runningWork)).toBe('ask-reset');
    expect(transportPress('primary', { running: false, phase: 'work' })).toBe('resume');
    expect(transportPress('primary', { running: false, phase: 'idle' })).toBe('start');
    expect(transportPress('primary', { running: false, phase: 'finished' })).toBe('start');
    expect(transportPress('reset', { running: false, phase: 'rest' })).toBe('ask-reset');
  });
});

describe('back on a running clock', () => {
  it('pauses a running clock, stays on an already paused clock, and leaves on the next back', () => {
    expect(backStep({ running: true, paused: false, confirming: false, leaveArmed: false })).toBe('pause');
    expect(backStep({ running: false, paused: true, confirming: false, leaveArmed: false })).toBe('stay');
    expect(backStep({ running: false, paused: true, confirming: false, leaveArmed: true })).toBe('exit');
    expect(backStep({ running: false, paused: false, confirming: false, leaveArmed: false })).toBe('exit');
  });

  it('closes a reset question before leaving', () => {
    expect(backStep({ running: true, paused: false, confirming: true, leaveArmed: true })).toBe('dismiss');
  });
});

describe('TV timer focus', () => {
  const forTime = ['primary', 'stop', 'reset'] as const;
  const amrap = ['primary', 'reset'] as const;

  it('starts focus on the transport row, never on Back', () => {
    expect(preferredTransportRole(tvTransportButtons({ ...running, mode: 'forTime' }))).not.toBe('back');
  });

  it('hides Back on the television clock and keeps the touch control on a phone or iPad', () => {
    expect(showsTimerScreenBack(true)).toBe(false);
    expect(showsTimerScreenBack(false)).toBe(true);
  });

  it('keeps a focusable Back on Fire TV and Android TV editors, and hides it on Apple TV', () => {
    expect(showsOnScreenBack(true, 'ios')).toBe(false);
    expect(showsOnScreenBack(true, 'android')).toBe(true);
    expect(showsOnScreenBack(false, 'ios')).toBe(true);
    expect(showsOnScreenBack(false, 'android')).toBe(true);
  });

  it('stays on the transport row on every television clock', () => {
    expect(nextRunningFocus('primary', 'up', [...amrap])).toBe('primary');
    expect(nextRunningFocus('primary', 'down', [...amrap])).toBe('primary');
    expect(nextRunningFocus('primary', 'right', [...forTime])).toBe('stop');
    expect(nextRunningFocus('reset', 'left', [...forTime])).toBe('stop');
    expect(preferredTransportRole(tvTransportButtons({ ...running, mode: 'amrap' }))).toBe('primary');
  });

  it('walks the transport row and stays there when the clock has no Back control', () => {
    expect(nextRunningFocus('back', 'down', [...forTime])).toBe('primary');
    expect(nextRunningFocus('primary', 'right', [...forTime])).toBe('stop');
    expect(nextRunningFocus('stop', 'right', [...forTime])).toBe('reset');
    expect(nextRunningFocus('reset', 'right', [...forTime])).toBe('reset');
    expect(nextRunningFocus('reset', 'left', [...forTime])).toBe('stop');
    expect(nextRunningFocus('primary', 'left', [...amrap])).toBe('primary');
    expect(nextRunningFocus('primary', 'up', [...amrap])).toBe('primary');
    expect(nextRunningFocus('primary', 'down', [...amrap])).toBe('primary');
  });

  it('moves up to a drawn Back control only when that control is in the graph', () => {
    const drawn = { onScreenBack: true } as const;
    expect(nextRunningFocus('back', 'down', [...forTime], drawn)).toBe('primary');
    expect(nextRunningFocus('primary', 'up', [...amrap], drawn)).toBe('back');
    expect(nextRunningFocus('back', 'up', [...amrap], drawn)).toBe('back');
    expect(nextRunningFocus('primary', 'down', [...amrap], drawn)).toBe('primary');
  });

  it('keeps a confirm dialog off the Back button', () => {
    expect(nextDialogFocus('safe', 'down')).toBe('destructive');
    expect(nextDialogFocus('destructive', 'up')).toBe('safe');
    expect(nextDialogFocus('safe', 'up')).toBe('safe');
    expect(nextDialogFocus('destructive', 'left')).toBe('destructive');
  });

  it('asks Are you sure, lands on No, and returns focus to Reset', () => {
    expect(RESET_CONFIRM).toEqual({ title: 'Are you sure?', yes: 'Yes', no: 'No', initialFocus: 'no' });
    expect(resetConfirmResult(RESET_CONFIRM.initialFocus)).toBe('keep');
    expect(resetConfirmResult('yes')).toBe('reset');
    expect(nextDialogFocus('safe', 'down')).toBe('destructive');
    expect(focusAfterResetPrompt()).toBe('reset');
  });
});
