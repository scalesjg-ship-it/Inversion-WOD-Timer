import { describe, expect, it } from 'vitest';

import {
  REVIEW_AFTER_BRANDING_MS,
  REVIEW_AFTER_FINISH_MS,
  REVIEW_MIN_AGE_MS,
  planReview,
  reviewDelayMs,
  shouldRequestReview,
  touchFirstLaunch,
  type ReviewEligibility,
  type ReviewRecord,
} from './eligibility';

const WEEK = REVIEW_MIN_AGE_MS;
const VERSION = '1.0.4';

function eligible(overrides: Partial<ReviewEligibility> = {}): ReviewEligibility {
  return {
    os: 'ios',
    tv: false,
    trigger: 'session',
    completedSessions: 3,
    firstLaunchAt: 1_000,
    now: 1_000 + WEEK,
    lastPromptedVersion: null,
    marketingVersion: VERSION,
    ...overrides,
  };
}

const aged: ReviewRecord = {
  firstLaunchAt: 0,
  completedSessions: 2,
  lastPromptedVersion: null,
};

describe('shouldRequestReview', () => {
  it('asks on the third finished session after a week, once per marketing version', () => {
    expect(shouldRequestReview(eligible())).toBe(true);
    expect(shouldRequestReview(eligible({ completedSessions: 2 }))).toBe(false);
    expect(shouldRequestReview(eligible({ completedSessions: 9 }))).toBe(true);
    expect(shouldRequestReview(eligible({ now: 1_000 + WEEK - 1 }))).toBe(false);
    expect(shouldRequestReview(eligible({ firstLaunchAt: null }))).toBe(false);
    expect(shouldRequestReview(eligible({ lastPromptedVersion: VERSION }))).toBe(false);
    expect(shouldRequestReview(eligible({ lastPromptedVersion: '1.0.3' }))).toBe(true);
    expect(shouldRequestReview(eligible({ marketingVersion: '' }))).toBe(false);
  });

  it('treats a branding send as enough, without three sessions', () => {
    expect(shouldRequestReview(eligible({ trigger: 'branding', completedSessions: 0 }))).toBe(true);
    expect(shouldRequestReview(eligible({ trigger: 'branding', completedSessions: 0, now: 1_000 + WEEK - 1 }))).toBe(false);
    expect(shouldRequestReview(eligible({ trigger: 'branding', completedSessions: 0, lastPromptedVersion: VERSION }))).toBe(false);
  });

  it('stays off Android, the web, and every TV', () => {
    expect(shouldRequestReview(eligible({ os: 'android' }))).toBe(false);
    expect(shouldRequestReview(eligible({ os: 'web' }))).toBe(false);
    expect(shouldRequestReview(eligible({ tv: true }))).toBe(false);
    expect(shouldRequestReview(eligible({ os: 'android', trigger: 'branding', completedSessions: 0 }))).toBe(false);
    expect(shouldRequestReview(eligible({ tv: true, trigger: 'branding', completedSessions: 0 }))).toBe(false);
  });
});

describe('planReview', () => {
  const phone = { now: WEEK, os: 'ios', tv: false, marketingVersion: VERSION };

  it('counts a finished session and prompts on the third one', () => {
    const second = planReview({ record: { ...aged, completedSessions: 1 }, trigger: 'session', ...phone });
    expect(second.record.completedSessions).toBe(2);
    expect(second.prompt).toBe(false);

    const third = planReview({ record: aged, trigger: 'session', ...phone });
    expect(third.record.completedSessions).toBe(3);
    expect(third.prompt).toBe(true);
  });

  it('keeps counting after this version already asked, and does not ask again', () => {
    const again = planReview({
      record: { ...aged, completedSessions: 3, lastPromptedVersion: VERSION },
      trigger: 'session',
      ...phone,
    });
    expect(again.record.completedSessions).toBe(4);
    expect(again.prompt).toBe(false);
  });

  it('asks again on a later marketing version without resetting the count', () => {
    const next = planReview({
      record: { ...aged, completedSessions: 3, lastPromptedVersion: '1.0.3' },
      trigger: 'session',
      ...phone,
      marketingVersion: VERSION,
    });
    expect(next.record.completedSessions).toBe(4);
    expect(next.prompt).toBe(true);
  });

  it('does not prompt a third session inside the first week', () => {
    const early = planReview({
      record: { firstLaunchAt: 5_000, completedSessions: 2, lastPromptedVersion: null },
      trigger: 'session',
      now: 5_000 + 3 * 24 * 60 * 60 * 1000,
      os: 'ios',
      tv: false,
      marketingVersion: VERSION,
    });
    expect(early.record.completedSessions).toBe(3);
    expect(early.prompt).toBe(false);
  });

  it('starts the week now for an install that has no stored clock', () => {
    const first = planReview({ record: null, trigger: 'session', now: 10, os: 'ios', tv: false, marketingVersion: VERSION });
    expect(first.record).toEqual({ firstLaunchAt: 10, completedSessions: 1, lastPromptedVersion: null });
    expect(first.prompt).toBe(false);
    expect(touchFirstLaunch(first.record, 99)).toBe(first.record);
  });

  it('prompts on a branding send without adding a session', () => {
    const sent = planReview({
      record: { firstLaunchAt: 0, completedSessions: 0, lastPromptedVersion: null },
      trigger: 'branding',
      ...phone,
    });
    expect(sent.prompt).toBe(true);
    expect(sent.record.completedSessions).toBe(0);
  });

  it('does not prompt a branding send on Android or TV', () => {
    const record = { firstLaunchAt: 0, completedSessions: 0, lastPromptedVersion: null };
    expect(planReview({ record, trigger: 'branding', ...phone, os: 'android' }).prompt).toBe(false);
    expect(planReview({ record, trigger: 'branding', ...phone, tv: true }).prompt).toBe(false);
  });
});

describe('reviewDelayMs', () => {
  it('waits out the finish bell, and a branding send only long enough to paint', () => {
    expect(reviewDelayMs('session')).toBe(REVIEW_AFTER_FINISH_MS);
    expect(REVIEW_AFTER_FINISH_MS).toBeGreaterThan(1_350);
    expect(reviewDelayMs('branding')).toBe(REVIEW_AFTER_BRANDING_MS);
    expect(REVIEW_AFTER_BRANDING_MS).toBeLessThan(REVIEW_AFTER_FINISH_MS);
  });
});
