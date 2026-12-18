import { describe, expect, it } from 'vitest';

import { tvTransportButtons } from '../tv/timerTransport';

import {
  buildSegments,
  complete,
  createInitial,
  cuesBetween,
  cueTimeline,
  DEFAULT_PART_CAP_SECONDS,
  MAX_PARTS,
  normalizeConfig,
  pause,
  project,
  snapshotFromElapsed,
  soundsForCues,
  jumpToElapsed,
  start,
  stepRound,
  totalDurationMs,
} from './engine';
import { formatSnapshot, modeTitle, nextPartLabel, partLabel, roundLabel, snapshotPhaseLabel } from './labels';
import {
  ANDROID_PENDING_LIMIT,
  IOS_PENDING_LIMIT,
  nextResyncElapsedMs,
  notificationPlan,
  PENDING_NOTIFICATION_LIMIT,
  selectLockedSchedule,
  selectUpcoming,
  lockedPlayedThrough,
} from './notificationPlan';
import { configFromIntervalPreset, defaultConfig, INTERVAL_PRESETS } from './presets';
import { applySave, presetSummary, readStoredPresets, serializePresetDocument } from './presetStore';
import type { TimerConfig, WorkoutPart } from './types';
import { addPart, editedPartName, movePart, newPart, removePart, replacePart, setPartRest } from './workoutParts';

const T0 = 1_700_000_000_000;
const MIN = 60_000;
const tabata = configFromIntervalPreset(INTERVAL_PRESETS.find((preset) => preset.id === 'tabata') ?? INTERVAL_PRESETS[0]!);

function part(config: TimerConfig, restAfterSeconds = 0, name = ''): WorkoutPart {
  return { name, config, restAfterSeconds };
}

/** AMRAP 12, rest 2:00, EMOM 10 × 1:00, rest 1:00, Tabata. Lead-in 10 s. */
function sample(leadInSeconds = 10): TimerConfig {
  return normalizeConfig({
    mode: 'multi',
    leadInSeconds,
    workSeconds: 0,
    restSeconds: 0,
    rounds: 1,
    warningSeconds: 0,
    parts: [
      part(defaultConfig('amrap'), 120),
      part(defaultConfig('emom'), 60),
      part(tabata, 0, 'Tabata'),
    ],
  });
}

const LEAD = 10_000;
const AMRAP_END = LEAD + 12 * MIN;
const EMOM_START = AMRAP_END + 2 * MIN;
const EMOM_END = EMOM_START + 10 * MIN;
const TABATA_START = EMOM_END + MIN;
const TABATA_END = TABATA_START + 8 * 20_000 + 7 * 10_000;

describe('single-mode timers are unchanged', () => {
  it('builds the same segments and snapshots with no part fields', () => {
    const amrap = createInitial(defaultConfig('amrap'));
    expect(amrap.segments.every((segment) => !('part' in segment) && !('between' in segment))).toBe(true);
    const snapshot = project(start(amrap, T0), T0 + 30_000);
    expect(Object.keys(snapshot)).not.toContain('part');
    expect(Object.keys(snapshot)).not.toContain('totalParts');
    expect(cueTimeline(amrap).some((timed) => timed.cue.type === 'part')).toBe(false);
  });
});

describe('normalizing a multi-part workout', () => {
  it('drops the rest after the last part and every part lead-in', () => {
    const config = normalizeConfig({
      ...sample(),
      parts: [part({ ...defaultConfig('amrap'), leadInSeconds: 30 }, 90), part(defaultConfig('emom'), 300)],
    });
    expect(config.parts?.map((item) => item.restAfterSeconds)).toEqual([90, 0]);
    expect(config.parts?.every((item) => item.config.leadInSeconds === 0)).toBe(true);
    expect(buildSegments(config).at(-1)).toMatchObject({ phase: 'work', part: 1 });
  });

  it('caps a For Time part before the last and leaves the last one open', () => {
    const forTime = defaultConfig('forTime');
    const config = normalizeConfig({ ...sample(), parts: [part(forTime, 60), part(forTime)] });
    expect(config.parts?.[0]?.config.workSeconds).toBe(DEFAULT_PART_CAP_SECONDS);
    expect(config.parts?.[1]?.config.workSeconds).toBe(0);
    expect(totalDurationMs(buildSegments(config))).toBe(Number.POSITIVE_INFINITY);
  });

  it('keeps between one and MAX_PARTS parts, drops nested workouts, and names parts', () => {
    const many = Array.from({ length: MAX_PARTS + 3 }, () => part(defaultConfig('amrap')));
    expect(normalizeConfig({ ...sample(), parts: many }).parts).toHaveLength(MAX_PARTS);
    const empty = normalizeConfig({ ...sample(), parts: [] });
    expect(empty.parts).toHaveLength(1);
    const nested = normalizeConfig({ ...sample(), parts: [part(sample()), part(defaultConfig('emom'), 0, '  Strength   finisher ')] });
    expect(nested.parts?.map((item) => item.name)).toEqual(['Strength finisher']);
    expect(sample().parts?.map((item) => item.name)).toEqual(['AMRAP 12:00', 'EMOM 10 × 01:00', 'Tabata']);
  });
});

describe('segments and boundaries between parts', () => {
  it('runs one lead-in, each part, and the rest between parts, with no trailing rest', () => {
    const segments = buildSegments(sample());
    expect(segments[0]).toEqual({ phase: 'leadIn', durationMs: LEAD, round: 0 });
    expect(segments.filter((segment) => segment.between).map((segment) => [segment.part, segment.durationMs])).toEqual([
      [0, 2 * MIN],
      [1, MIN],
    ]);
    expect(segments.filter((segment) => segment.part === 1 && segment.phase === 'work')).toHaveLength(10);
    expect(segments.filter((segment) => segment.part === 2 && segment.phase === 'rest')).toHaveLength(7);
    expect(segments.at(-1)).toMatchObject({ phase: 'work', part: 2, round: 8 });
    expect(totalDurationMs(segments)).toBe(TABATA_END);
  });

  it('moves from the end of a part into the rest, then into the next part', () => {
    const state = start(createInitial(sample()), T0);
    const lastAmrap = snapshotFromElapsed(state, AMRAP_END - 1);
    expect(lastAmrap).toMatchObject({ phase: 'work', part: 0, totalParts: 3, betweenParts: false, nextPartName: 'EMOM 10 × 01:00' });
    const rest = snapshotFromElapsed(state, AMRAP_END);
    expect(rest).toMatchObject({ phase: 'rest', part: 0, betweenParts: true, displayMs: 2 * MIN });
    expect(roundLabel(rest, state.config)).toBe('Rest between parts');
    const emom = snapshotFromElapsed(state, EMOM_START);
    expect(emom).toMatchObject({ phase: 'work', part: 1, round: 1, totalRounds: 10, partName: 'EMOM 10 × 01:00', nextPartName: 'Tabata' });
    expect(roundLabel(emom, state.config)).toBe('Round 1 of 10');
    const tabataRest = snapshotFromElapsed(state, TABATA_START + 20_000);
    expect(tabataRest).toMatchObject({ phase: 'rest', part: 2, betweenParts: false, round: 1, totalRounds: 8, nextPartName: null });
    const done = snapshotFromElapsed(state, TABATA_END);
    expect(done).toMatchObject({ phase: 'finished', part: 2, round: 8, totalRounds: 8 });
  });

  it('runs back to back when there is no rest between parts', () => {
    const config = normalizeConfig({ ...sample(0), parts: [part(defaultConfig('amrap'), 0), part(defaultConfig('emom'))] });
    const state = start(createInitial(config), T0);
    expect(snapshotFromElapsed(state, 12 * MIN - 1)).toMatchObject({ part: 0 });
    expect(snapshotFromElapsed(state, 12 * MIN)).toMatchObject({ part: 1, phase: 'work', round: 1 });
    expect(buildSegments(config).some((segment) => segment.between)).toBe(false);
  });

  it('counts a For Time part up and shows its cap', () => {
    const config = normalizeConfig({
      ...sample(0),
      parts: [part({ ...defaultConfig('forTime'), workSeconds: 5 * 60 }, 60), part(defaultConfig('amrap'))],
    });
    const state = start(createInitial(config), T0);
    const snapshot = snapshotFromElapsed(state, 42_000);
    expect(formatSnapshot(snapshot, config)).toBe('00:42');
    expect(roundLabel(snapshot, config)).toBe('Cap 05:00');
    expect(snapshotPhaseLabel(snapshot, config)).toBe('For time');
    // The cap ends the part on its own and the workout moves on.
    expect(snapshotFromElapsed(state, 5 * MIN)).toMatchObject({ betweenParts: true });
  });

  it('labels the part and the next part, and nothing on a single timer', () => {
    const state = start(createInitial(sample()), T0);
    const snapshot = snapshotFromElapsed(state, EMOM_START + 1000);
    expect(partLabel(snapshot)).toBe('Part 2 of 3 · EMOM 10 × 01:00');
    expect(nextPartLabel(snapshot)).toBe('Next: Tabata');
    expect(nextPartLabel(snapshotFromElapsed(state, TABATA_START))).toBe('Last part');
    expect(nextPartLabel(snapshotFromElapsed(state, TABATA_END))).toBeNull();
    const single = project(start(createInitial(defaultConfig('amrap')), T0), T0 + 1000);
    expect(partLabel(single)).toBeNull();
    expect(nextPartLabel(single)).toBeNull();
    const idle = project(createInitial(sample()), T0);
    expect(idle).toMatchObject({ phase: 'idle', part: 0, displayMs: 12 * MIN });
    expect(snapshotPhaseLabel(idle, sample())).toBe('Multi-part');
  });
});

describe('cues at a part change', () => {
  it('announces each new part apart from rounds, and not the first part', () => {
    const timeline = cueTimeline(createInitial(sample()));
    const parts = timeline.filter((timed) => timed.cue.type === 'part');
    expect(parts).toEqual([
      { atElapsedMs: EMOM_START, cue: { type: 'part', part: 1, name: 'EMOM 10 × 01:00' } },
      { atElapsedMs: TABATA_START, cue: { type: 'part', part: 2, name: 'Tabata' } },
    ]);
  });

  it('plays the part chime at a part change, and the usual sounds inside a part', () => {
    const state = createInitial(sample());
    expect(soundsForCues(cuesBetween(state, EMOM_START - 1, EMOM_START))).toEqual(['part']);
    expect(soundsForCues(cuesBetween(state, AMRAP_END - 1, AMRAP_END))).toEqual(['bell']);
    // EMOM round 2 starts right after round 1: one start beep, not the chime.
    expect(soundsForCues(cuesBetween(state, EMOM_START + MIN - 1, EMOM_START + MIN))).toEqual(['start']);
    expect(soundsForCues(cuesBetween(state, TABATA_END - 1, TABATA_END))).toEqual(['bell']);
  });

  it('plays the chime when a part follows with no rest', () => {
    const config = normalizeConfig({ ...sample(0), parts: [part(defaultConfig('amrap'), 0), part(defaultConfig('emom'))] });
    expect(soundsForCues(cuesBetween(createInitial(config), 12 * MIN - 1, 12 * MIN))).toEqual(['part']);
  });
});

describe('pause across a part change', () => {
  it('holds the clock in the old part and changes part on timer time after resume', () => {
    let state = start(createInitial(sample()), T0);
    // Pause 5 s before the AMRAP ends, for ten minutes of wall time.
    state = pause(state, T0 + AMRAP_END - 5000);
    const held = project(state, T0 + AMRAP_END + 10 * MIN);
    expect(held).toMatchObject({ paused: true, part: 0, phase: 'work', displayMs: 5000 });
    state = start(state, T0 + AMRAP_END + 10 * MIN);
    expect(project(state, T0 + AMRAP_END + 10 * MIN + 4999)).toMatchObject({ part: 0, phase: 'work' });
    expect(project(state, T0 + AMRAP_END + 10 * MIN + 5000)).toMatchObject({ part: 0, betweenParts: true });
    // A pause inside the rest between parts keeps "rest", then the next part starts on time.
    state = pause(state, T0 + AMRAP_END + 10 * MIN + 65_000);
    state = start(state, T0 + AMRAP_END + 30 * MIN);
    expect(project(state, T0 + AMRAP_END + 30 * MIN + 59_999)).toMatchObject({ betweenParts: true });
    expect(project(state, T0 + AMRAP_END + 30 * MIN + 60_000)).toMatchObject({ part: 1, phase: 'work', round: 1 });
  });
});

describe('Finish in a For Time part', () => {
  const config = normalizeConfig({
    ...sample(0),
    parts: [part({ ...defaultConfig('forTime'), workSeconds: 10 * 60 }, 90), part(defaultConfig('amrap'), 0), part(defaultConfig('forTime'))],
  });

  it('moves on to the rest after the part and keeps running', () => {
    let state = start(createInitial(config), T0);
    state = complete(state, T0 + 4 * MIN);
    expect(state.status).toBe('running');
    expect(project(state, T0 + 4 * MIN)).toMatchObject({ betweenParts: true, displayMs: 90_000 });
    expect(project(state, T0 + 4 * MIN + 90_000)).toMatchObject({ part: 1, phase: 'work' });
  });

  it('keeps a paused clock paused when it moves on', () => {
    let state = start(createInitial(config), T0);
    state = pause(state, T0 + MIN);
    state = complete(state, T0 + 2 * MIN);
    expect(state.status).toBe('paused');
    expect(project(state, T0 + 3 * MIN)).toMatchObject({ betweenParts: true, paused: true });
  });

  it('ends the workout from the last part, and does nothing special in other modes', () => {
    let state = start(createInitial(config), T0);
    state = complete(state, T0 + 10 * MIN + 90_000 + 12 * MIN + 3 * MIN);
    expect(state.status).toBe('finished');
    // The open For Time at the end shows its time, as a single For Time does.
    expect(project(state, T0 + 99 * MIN)).toMatchObject({ phase: 'finished', part: 2, displayMs: 3 * MIN });
    // An AMRAP part has no Finish: complete() stops the workout as it does today.
    const amrapFirst = normalizeConfig({ ...sample(0), parts: [part(defaultConfig('amrap'), 60), part(defaultConfig('emom'))] });
    expect(complete(start(createInitial(amrapFirst), T0), T0 + MIN).status).toBe('finished');
  });

  it('labels the button Finish part when another part follows', () => {
    expect(tvTransportButtons({ phase: 'work', running: true, paused: false, mode: 'forTime', morePartsAfter: true }).map((b) => b.label)).toContain(
      'Finish part',
    );
    expect(tvTransportButtons({ phase: 'work', running: true, paused: false, mode: 'forTime' }).map((b) => b.label)).toContain('Finish');
    expect(tvTransportButtons({ phase: 'work', running: true, paused: false, mode: 'amrap', morePartsAfter: true }).map((b) => b.role)).not.toContain(
      'stop',
    );
  });

  it('steps rounds inside the current part for the TV remote and the phone remote', () => {
    let state = start(createInitial(sample()), T0);
    // AMRAP is one work segment. Next round must not skip into the EMOM.
    state = stepRound(state, 1, T0 + MIN);
    expect(project(state, T0 + MIN)).toMatchObject({ part: 0, phase: 'work' });

    state = jumpToElapsed(start(createInitial(sample()), T0), TABATA_START + 1_000, T0);
    expect(project(state, T0)).toMatchObject({ part: 2, round: 1 });
    const nextRound = stepRound(state, 1, T0);
    expect(project(nextRound, T0)).toMatchObject({ part: 2, round: 2 });
    const previous = stepRound(state, -1, T0);
    expect(project(previous, T0)).toMatchObject({ part: 2, round: 1 });
    const last = jumpToElapsed(start(createInitial(sample()), T0), TABATA_END - 1_000, T0);
    expect(project(stepRound(last, 1, T0), T0)).toMatchObject({ part: 2 });
  });
});

describe('locked-screen notifications across parts', () => {
  // With the voice countdown on, every boundary adds three, two, one: this
  // workout then has far more cues than the phone can hold at once.
  const voice = { voiceCountdown: true };

  it('keeps the nearest 60 across every part and titles the part changes', () => {
    const state = start(createInitial(sample()), T0);
    const plan = notificationPlan(state, 'Gym', voice);
    expect(plan.length).toBeGreaterThan(PENDING_NOTIFICATION_LIMIT);
    expect(plan.find((item) => item.atElapsedMs === EMOM_START)).toMatchObject({ title: 'Part 2: EMOM 10 × 01:00', sound: 'part' });
    expect(plan.find((item) => item.atElapsedMs === TABATA_START)).toMatchObject({ title: 'Part 3: Tabata', sound: 'part' });

    const first = selectUpcoming(plan, state, T0, PENDING_NOTIFICATION_LIMIT);
    expect(first).toHaveLength(PENDING_NOTIFICATION_LIMIT);
    const times = first.map((item) => item.item.atElapsedMs);
    expect(times).toEqual([...times].sort((a, b) => a - b));
    expect(times[0]).toBeGreaterThan(0);
    // What was left out is all later than what was kept.
    const kept = new Set(times);
    const leftOut = plan.filter((item) => item.atElapsedMs > 400 && !kept.has(item.atElapsedMs));
    expect(Math.min(...leftOut.map((item) => item.atElapsedMs))).toBeGreaterThan(Math.max(...times));
  });

  it('asks to schedule again halfway through the kept cues, and picks up later parts then', () => {
    const state = start(createInitial(sample()), T0);
    const plan = notificationPlan(state, 'Gym', voice);
    const first = selectUpcoming(plan, state, T0, PENDING_NOTIFICATION_LIMIT);
    const resyncAt = nextResyncElapsedMs(plan, state, T0, PENDING_NOTIFICATION_LIMIT);
    expect(resyncAt).toBe((first[PENDING_NOTIFICATION_LIMIT / 2]?.item.atElapsedMs ?? 0) - 2000);

    const later = selectUpcoming(plan, state, T0 + (resyncAt ?? 0), PENDING_NOTIFICATION_LIMIT);
    expect(later).toHaveLength(PENDING_NOTIFICATION_LIMIT);
    expect(later.at(-1)?.item.atElapsedMs).toBeGreaterThan(first.at(-1)?.item.atElapsedMs ?? 0);
    // Near the end everything fits, so no further resync is needed.
    expect(nextResyncElapsedMs(plan, state, T0 + TABATA_START, PENDING_NOTIFICATION_LIMIT)).toBeNull();
    expect(nextResyncElapsedMs(plan, pause(state, T0 + 1000), T0 + 2000, PENDING_NOTIFICATION_LIMIT)).toBeNull();
  });

  it('measures fire times on timer time after a pause across a part change', () => {
    let state = start(createInitial(sample()), T0);
    state = pause(state, T0 + AMRAP_END - 5000);
    expect(selectUpcoming(notificationPlan(state, 'Gym'), state, T0 + AMRAP_END, 60)).toEqual([]);
    state = start(state, T0 + AMRAP_END + 10 * MIN);
    const next = selectUpcoming(notificationPlan(state, 'Gym'), state, T0 + AMRAP_END + 10 * MIN, 60);
    expect(next.find((item) => item.item.title.startsWith('Part 2'))?.fireAtMs).toBe(T0 + AMRAP_END + 10 * MIN + 5000 + 2 * MIN);
  });

  it('keeps alarms past the first 60 cues while the phone is locked', () => {
    const state = start(createInitial(sample()), T0);
    const plan = notificationPlan(state, 'Gym', voice);
    expect(plan.length).toBeGreaterThan(60);
    const android = selectLockedSchedule(plan, state, T0, ANDROID_PENDING_LIMIT);
    expect(android.length).toBeGreaterThan(60);
    expect(android.at(-1)?.item.atElapsedMs).toBe(plan.at(-1)?.atElapsedMs);
    const iphone = selectLockedSchedule(plan, state, T0, IOS_PENDING_LIMIT);
    expect(iphone.length).toBe(IOS_PENDING_LIMIT);
    const tabata = plan.find((item) => item.atElapsedMs === TABATA_START);
    expect(tabata).toBeDefined();
    expect(iphone.some((item) => item.item.atElapsedMs === TABATA_START)).toBe(true);
    expect(iphone.some((item) => item.item.atElapsedMs === EMOM_START)).toBe(true);
    // A refresh at the moment a cue is due still includes that cue.
    const due = iphone[10]?.item.atElapsedMs ?? 0;
    const refreshed = selectLockedSchedule(plan, state, T0 + due, IOS_PENDING_LIMIT);
    expect(refreshed.some((item) => item.item.atElapsedMs === due)).toBe(true);
  });

  it('does not schedule a cue that already played when the app supplies a floor', () => {
    const state = start(createInitial(sample()), T0);
    const plan = notificationPlan(state, 'Gym', voice);
    const played = plan.find((item) => item.atElapsedMs > 5_000);
    expect(played).toBeDefined();
    const at = played?.atElapsedMs ?? 0;
    const now = T0 + at + 200;
    // A periodic refresh still includes a cue that is already due, so the
    // alarm firing during the swap is not cancelled.
    expect(selectLockedSchedule(plan, state, now, IOS_PENDING_LIMIT).some((item) => item.item.atElapsedMs === at)).toBe(true);
    // Locking the phone, seeking, or toggling voice passes the elapsed time
    // already played in the app. That cue must not be queued again.
    const floored = selectLockedSchedule(plan, state, now, IOS_PENDING_LIMIT, at);
    expect(floored.some((item) => item.item.atElapsedMs === at)).toBe(false);
    expect(floored.some((item) => item.item.atElapsedMs > at)).toBe(true);
  });

  it('applies the grace only on the periodic resync', () => {
    expect(lockedPlayedThrough('resync', 12_000)).toBeUndefined();
    expect(lockedPlayedThrough('app-state', 12_000)).toBe(12_000);
    expect(lockedPlayedThrough('seek', 8_000)).toBe(8_000);
    expect(lockedPlayedThrough('voice', 4_000)).toBe(4_000);
  });
});

describe('editing parts', () => {
  it('adds a part with a rest before it, up to the limit', () => {
    let config = normalizeConfig({ ...sample(), parts: [part(defaultConfig('amrap'))] });
    config = addPart(config, newPart('tabata'));
    expect(config.parts?.map((item) => [item.name, item.restAfterSeconds])).toEqual([
      ['AMRAP 12:00', 60],
      ['Tabata', 0],
    ]);
    for (let index = 0; index < MAX_PARTS + 2; index += 1) config = addPart(config, newPart('emom'));
    expect(config.parts).toHaveLength(MAX_PARTS);
    expect(newPart('forTime').config.workSeconds).toBe(12 * 60);
  });

  it('moves parts and keeps each rest in its slot, and never leaves a trailing rest', () => {
    const moved = movePart(sample(), 2, -1);
    expect(moved.parts?.map((item) => [item.name, item.restAfterSeconds])).toEqual([
      ['AMRAP 12:00', 120],
      ['Tabata', 60],
      ['EMOM 10 × 01:00', 0],
    ]);
    expect(movePart(sample(), 0, -1)).toEqual(sample());
    expect(setPartRest(sample(), 2, 300).parts?.[2]?.restAfterSeconds).toBe(0);
  });

  it('renames an edited part for its new settings unless someone named it', () => {
    const amrap = sample().parts?.[0];
    expect(editedPartName(amrap, 'AMRAP 12:00', 'AMRAP')).toBe('');
    expect(editedPartName(amrap, 'AMRAP', 'AMRAP')).toBe('');
    expect(editedPartName(amrap, 'Team chipper', 'AMRAP')).toBe('Team chipper');
    expect(editedPartName(sample().parts?.[2], 'Tabata', 'Intervals')).toBe('Tabata');
    const renamed = replacePart(sample(), 0, { ...defaultConfig('amrap'), workSeconds: 15 * 60 }, editedPartName(amrap, 'AMRAP 12:00', 'AMRAP'));
    expect(renamed.parts?.[0]?.name).toBe('AMRAP 15:00');
  });

  it('keeps a typed countdown name when its length changes', () => {
    const named = replacePart(sample(), 0, { ...defaultConfig('countdown'), workSeconds: 300 }, 'Warmup');
    const warmup = named.parts?.[0];
    const kept = editedPartName(warmup, warmup?.name ?? '', modeTitle('countdown'));
    const shorter = replacePart(named, 0, { ...defaultConfig('countdown'), workSeconds: 90 }, kept);
    expect(shorter.parts?.[0]?.name).toBe('Warmup');

    const generated = replacePart(sample(), 0, { ...defaultConfig('countdown'), workSeconds: 300 }, '');
    const countdown = generated.parts?.[0];
    expect(countdown?.name).toBe('Countdown 05:00');
    const regenerated = editedPartName(countdown, countdown?.name ?? '', modeTitle('countdown'));
    const changed = replacePart(generated, 0, { ...defaultConfig('countdown'), workSeconds: 90 }, regenerated);
    expect(changed.parts?.[0]?.name).toBe('Countdown 01:30');
  });

  it('removes parts but keeps one, and replaces a part keeping its rest', () => {
    let config = removePart(sample(), 1);
    expect(config.parts?.map((item) => item.name)).toEqual(['AMRAP 12:00', 'Tabata']);
    config = removePart(removePart(config, 0), 0);
    expect(config.parts).toHaveLength(1);
    const replaced = replacePart(sample(), 0, { ...defaultConfig('amrap'), workSeconds: 15 * 60 }, '');
    expect(replaced.parts?.[0]).toMatchObject({ name: 'AMRAP 15:00', restAfterSeconds: 120 });
  });
});

describe('multi-part presets', () => {
  it('saves and reads back a named workout, and summarizes it', () => {
    const saved = applySave([], { name: 'Saturday', config: sample(), now: 5 });
    expect(saved.result.ok).toBe(true);
    const round = readStoredPresets(JSON.parse(serializePresetDocument(saved.presets)) as unknown);
    expect(round.migrated).toBe(false);
    expect(round.presets[0]).toMatchObject({ name: 'Saturday', mode: 'multi' });
    expect(round.presets[0]?.config).toEqual(sample());
    expect(presetSummary(sample())).toBe('10s lead-in · AMRAP 12:00, rest 02:00, EMOM 10 × 01:00, rest 01:00, Tabata');
  });

  it('leaves single-mode presets as they are and drops a workout with broken parts', () => {
    const single = applySave([], { name: 'Boxing', config: defaultConfig('intervals'), now: 1 }).presets;
    const document = JSON.parse(serializePresetDocument(single)) as { presets: unknown[] };
    document.presets.push({ id: 'broken', name: 'Broken', mode: 'multi', config: { mode: 'multi', parts: [{ config: { mode: 'multi' } }] }, updatedAt: 2 });
    document.presets.push({ id: 'empty', name: 'Empty', mode: 'multi', config: { mode: 'multi', parts: [] }, updatedAt: 3 });
    const read = readStoredPresets(document);
    expect(read.presets.map((preset) => preset.name)).toEqual(['Boxing']);
    expect(read.presets[0]?.config).toEqual(single[0]?.config);
    expect(read.presets[0]?.config).not.toHaveProperty('parts');
  });
});
