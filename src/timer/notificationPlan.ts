import { cueTimeline, elapsedMs, soundsForCues } from './engine';
import type { Cue, CueScheduleOptions, EngineState, SoundName, TimerConfig } from './types';

export interface NotificationPlanItem {
  atElapsedMs: number;
  title: string;
  body: string;
  sound: SoundName;
}

export interface ScheduledNotification {
  fireAtMs: number;
  item: NotificationPlanItem;
}

interface CueGroup {
  atElapsedMs: number;
  cues: Cue[];
}

function groupCues(state: EngineState, options?: CueScheduleOptions): CueGroup[] {
  const groups: CueGroup[] = [];
  for (const timed of cueTimeline(state, options)) {
    const last = groups[groups.length - 1];
    if (last && last.atElapsedMs === timed.atElapsedMs) {
      last.cues.push(timed.cue);
    } else {
      groups.push({ atElapsedMs: timed.atElapsedMs, cues: [timed.cue] });
    }
  }
  return groups;
}

/**
 * Pending local notifications the app keeps at once. iOS allows 64 per app;
 * the margin leaves room for the system. A long multi-part workout has more
 * cues than this, so the plan is rescheduled as the workout goes on.
 */
export const PENDING_NOTIFICATION_LIMIT = 60;

function primarySound(sounds: SoundName[]): SoundName {
  if (sounds.includes('bell')) return 'bell';
  if (sounds.includes('part')) return 'part';
  if (sounds.includes('start')) return 'start';
  if (sounds.includes('warning')) return 'warning';
  if (sounds.includes('three')) return 'three';
  if (sounds.includes('two')) return 'two';
  if (sounds.includes('one')) return 'one';
  return 'tick';
}

function titleFor(sound: SoundName, cues: Cue[], config: TimerConfig): string {
  if (cues.some((cue) => cue.type === 'finished')) return 'Done';
  const part = cues.find((cue): cue is Extract<Cue, { type: 'part' }> => cue.type === 'part');
  if (part) return `Part ${part.part + 1}: ${part.name}`;
  switch (sound) {
    case 'part':
      return 'Next part';
    case 'tick':
      return cues.some((cue) => cue.type === 'phase' && cue.phase === 'leadIn')
        ? 'Get ready'
        : 'Countdown';
    case 'warning':
      return warningTitle(cues, config);
    case 'start':
      return 'Go';
    case 'bell':
      return 'Round over';
    case 'three':
      return 'Three';
    case 'two':
      return 'Two';
    case 'one':
      return 'One';
    default: {
      const exhaustive: never = sound;
      return exhaustive;
    }
  }
}

/** A multi-part workout has no warning of its own; each part may have one. */
function warningTitle(cues: Cue[], config: TimerConfig): string {
  if (config.mode !== 'multi') return `${config.warningSeconds}s warning`;
  return cues.some((cue) => cue.type === 'warning') ? 'Warning' : 'Countdown';
}

export function notificationPlan(
  state: EngineState,
  gymName: string,
  options?: CueScheduleOptions,
): NotificationPlanItem[] {
  const items: NotificationPlanItem[] = [];
  for (const group of groupCues(state, options)) {
    const sounds = soundsForCues(group.cues);
    if (sounds.length === 0) continue;
    const sound = primarySound(sounds);
    items.push({
      atElapsedMs: group.atElapsedMs,
      title: titleFor(sound, group.cues, state.config),
      body: gymName,
      sound,
    });
  }
  return items;
}

/**
 * Upcoming cues only, nearest first, capped for the platform pending-notification
 * limit. Across a multi-part workout the cap counts every part together.
 */
export function selectUpcoming(
  plan: NotificationPlanItem[],
  state: EngineState,
  nowMs: number,
  limit: number,
): ScheduledNotification[] {
  if (state.status !== 'running') return [];
  const elapsed = elapsedMs(state, nowMs);
  const upcoming: ScheduledNotification[] = [];
  for (const item of plan) {
    if (item.atElapsedMs <= elapsed + 400) continue;
    upcoming.push({
      fireAtMs: nowMs + (item.atElapsedMs - elapsed),
      item,
    });
    if (upcoming.length >= limit) break;
  }
  return upcoming;
}

/**
 * When the cap cut the plan short, the timer time at which to schedule again:
 * once half of the scheduled cues have played, so the phone always holds the
 * next stretch of the workout if it locks. Null when every remaining cue fits.
 */
export function nextResyncElapsedMs(
  plan: NotificationPlanItem[],
  state: EngineState,
  nowMs: number,
  limit: number,
): number | null {
  if (state.status !== 'running' || limit < 2) return null;
  const elapsed = elapsedMs(state, nowMs);
  const upcoming = plan.filter((item) => item.atElapsedMs > elapsed + 400);
  if (upcoming.length <= limit) return null;
  return upcoming[Math.floor(limit / 2)]?.atElapsedMs ?? null;
}
