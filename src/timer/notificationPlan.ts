import { cueTimeline, elapsedMs, snapshotFromElapsed, soundsForCues } from './engine';
import { warningAnnounceSeconds } from './labels';
import type { Cue, CueScheduleOptions, EngineState, SoundName } from './types';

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
 * iOS allows 64 pending local notifications per app and will not wake the app
 * when one fires. One slot stays free for the system.
 */
export const IOS_PENDING_LIMIT = 63;
/**
 * Android alarm-clock notifications are real alarms. They fire while the
 * phone is locked and the process is suspended, so the whole remaining
 * workout can be scheduled at once instead of the iOS batch.
 */
export const ANDROID_PENDING_LIMIT = 400;
/** @deprecated Use pendingLimitFor. Kept for the nearest-window tests. */
export const PENDING_NOTIFICATION_LIMIT = 60;

export function pendingLimitFor(os: string): number {
  return os === 'android' ? ANDROID_PENDING_LIMIT : IOS_PENDING_LIMIT;
}

/** Part changes, round bells, start horns, warnings, and the finish. Voice counts are not. */
export function isStructuralAlarm(item: Pick<NotificationPlanItem, 'sound' | 'title'>): boolean {
  if (item.title === 'Done' || item.title.startsWith('Part ')) return true;
  return item.sound === 'bell' || item.sound === 'part' || item.sound === 'start' || item.sound === 'warning';
}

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

function titleFor(sound: SoundName, cues: Cue[], state: EngineState, atElapsedMs: number): string {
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
      return warningTitle(state, atElapsedMs);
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

/** The seconds left when this warning fires, from the part that owns the phase. */
function warningTitle(state: EngineState, atElapsedMs: number): string {
  const snapshot = snapshotFromElapsed(state, atElapsedMs);
  const seconds = warningAnnounceSeconds(state.config, snapshot.part, snapshot.remainingInPhaseMs);
  return `${seconds}s warning`;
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
      title: titleFor(sound, group.cues, state, group.atElapsedMs),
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
 * When the cap cut the plan short, the timer time at which to schedule again.
 * Two seconds before the halfway cue, so replacing the queue does not cancel
 * the notification that is about to fire. Null when every remaining cue fits,
 * which is the Android case for a normal workout.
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
  const halfway = upcoming[Math.floor(limit / 2)]?.atElapsedMs;
  if (halfway == null) return null;
  return Math.max(elapsed + 1000, halfway - 2000);
}

const LOCKED_GRACE_MS = 1500;

/** Why the locked-screen queue is being written again. */
export type LockedReschedule = 'resync' | 'app-state' | 'seek' | 'voice';

/**
 * The periodic resync keeps the 1.5s grace so the alarm that is firing is not
 * cancelled. Locking the phone, seeking, and the voice toggle pass the elapsed
 * time already played in the app, so that cue is not queued a second time.
 */
export function lockedPlayedThrough(reason: LockedReschedule, lastElapsedMs: number): number | undefined {
  switch (reason) {
    case 'resync':
      return undefined;
    case 'app-state':
    case 'seek':
    case 'voice':
      return lastElapsedMs;
    default: {
      const unexpected: never = reason;
      return unexpected;
    }
  }
}

/**
 * What to hand the OS for a locked phone.
 * Android receives every remaining cue, so alarms keep firing past the first
 * 60 with the screen off. iOS receives at most `limit` requests: every part
 * change, round bell, warning, start, and the finish across the whole workout
 * is reserved first, and the leftover slots go to the nearest voice counts.
 * A cue that is already due by less than a second and a half is included on a
 * periodic refresh, so replacing the queue does not cancel the alarm that is
 * firing. `playedThroughMs` is the elapsed time already played in the app.
 * When it is set, cues at or before that time stay out of the queue.
 */
export function selectLockedSchedule(
  plan: NotificationPlanItem[],
  state: EngineState,
  nowMs: number,
  limit: number,
  playedThroughMs?: number,
): ScheduledNotification[] {
  if (state.status !== 'running' || limit <= 0) return [];
  const elapsed = elapsedMs(state, nowMs);
  const cutoff = playedThroughMs == null ? elapsed - LOCKED_GRACE_MS : playedThroughMs;
  const future = plan.filter((item) => item.atElapsedMs > cutoff);
  const toFire = (item: NotificationPlanItem): ScheduledNotification => ({
    fireAtMs: Math.max(nowMs + 100, nowMs + (item.atElapsedMs - elapsed)),
    item,
  });
  if (future.length <= limit) return future.map(toFire);
  // Part changes and the finish are the alarms a locked phone must not lose,
  // even when they sit past the first screenful of voice counts.
  const priority = future.filter((item) => item.title.startsWith('Part ') || item.title === 'Done');
  const priorityAt = new Set(priority.map((item) => item.atElapsedMs));
  const reserved = priority.slice(0, limit);
  for (const item of future) {
    if (reserved.length >= limit) break;
    if (!isStructuralAlarm(item) || priorityAt.has(item.atElapsedMs)) continue;
    reserved.push(item);
  }
  const reservedAt = new Set(reserved.map((item) => item.atElapsedMs));
  const nearest: NotificationPlanItem[] = [];
  for (const item of future) {
    if (reservedAt.has(item.atElapsedMs)) continue;
    if (reserved.length + nearest.length >= limit) break;
    nearest.push(item);
  }
  return [...reserved, ...nearest].sort((left, right) => left.atElapsedMs - right.atElapsedMs).map(toFire);
}
