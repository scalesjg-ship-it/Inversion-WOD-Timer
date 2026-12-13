/** Completed phone-started sessions before the system rating sheet may appear. */
export const REVIEW_SESSIONS_REQUIRED = 3;

/**
 * Apple asks for time after install. An install from before this feature has
 * no earlier timestamp, so the first run of this version starts the clock.
 */
export const REVIEW_MIN_AGE_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * The finish bell is 1.35s. Wait until it has ended and the finish screen
 * has settled before the system sheet can cover it.
 */
export const REVIEW_AFTER_FINISH_MS = 2_000;

/** A branding send has no bell. A short pause lets that success paint first. */
export const REVIEW_AFTER_BRANDING_MS = 500;

export type ReviewTrigger = 'session' | 'branding';

export interface ReviewRecord {
  firstLaunchAt: number;
  completedSessions: number;
  lastPromptedVersion: string | null;
}

export interface ReviewEligibility {
  os: string;
  /** True on Apple TV and Android TV. The sheet is iPhone-only. */
  tv: boolean;
  trigger: ReviewTrigger;
  completedSessions: number;
  firstLaunchAt: number | null;
  now: number;
  lastPromptedVersion: string | null;
  marketingVersion: string;
}

/** iPhone and iPad phone builds. tvOS reports `ios` as well, so the TV flag is required. */
export function isIphoneReviewTarget(os: string, tv: boolean): boolean {
  return os === 'ios' && !tv;
}

/**
 * Whether this moment may call `StoreReview.requestReview()`.
 * A finished phone-started session needs three completions. A successful
 * phone-to-TV branding send does not. Both still wait out the first week
 * and one prompt per marketing version.
 */
export function shouldRequestReview(input: ReviewEligibility): boolean {
  if (!isIphoneReviewTarget(input.os, input.tv)) return false;
  if (input.marketingVersion.length === 0) return false;
  if (input.lastPromptedVersion === input.marketingVersion) return false;
  if (input.firstLaunchAt == null || !Number.isFinite(input.firstLaunchAt)) return false;
  if (input.now - input.firstLaunchAt < REVIEW_MIN_AGE_MS) return false;
  switch (input.trigger) {
    case 'branding':
      return true;
    case 'session':
      return input.completedSessions >= REVIEW_SESSIONS_REQUIRED;
    default: {
      const unexpected: never = input.trigger;
      return unexpected;
    }
  }
}

const SESSION_CAP = 1_000_000;

export function withCompletedSession(record: ReviewRecord): ReviewRecord {
  return {
    ...record,
    completedSessions: Math.min(SESSION_CAP, record.completedSessions + 1),
  };
}

export function withPromptedVersion(record: ReviewRecord, marketingVersion: string): ReviewRecord {
  return { ...record, lastPromptedVersion: marketingVersion };
}

/** Missing storage starts the 7-day clock at `now`. An existing record is kept. */
export function touchFirstLaunch(record: ReviewRecord | null, now: number): ReviewRecord {
  if (record) return record;
  return { firstLaunchAt: now, completedSessions: 0, lastPromptedVersion: null };
}

export function reviewDelayMs(trigger: ReviewTrigger): number {
  switch (trigger) {
    case 'session':
      return REVIEW_AFTER_FINISH_MS;
    case 'branding':
      return REVIEW_AFTER_BRANDING_MS;
    default: {
      const unexpected: never = trigger;
      return unexpected;
    }
  }
}

/**
 * Apply one trigger to the stored record and decide whether to prompt.
 * Session triggers count the completion even when the sheet stays hidden.
 * Branding does not change the session count.
 */
export function planReview(input: {
  record: ReviewRecord | null;
  trigger: ReviewTrigger;
  now: number;
  os: string;
  tv: boolean;
  marketingVersion: string;
}): { record: ReviewRecord; prompt: boolean } {
  const seeded = touchFirstLaunch(input.record, input.now);
  const record = input.trigger === 'session' ? withCompletedSession(seeded) : seeded;
  return {
    record,
    prompt: shouldRequestReview({
      os: input.os,
      tv: input.tv,
      trigger: input.trigger,
      completedSessions: record.completedSessions,
      firstLaunchAt: record.firstLaunchAt,
      now: input.now,
      lastPromptedVersion: record.lastPromptedVersion,
      marketingVersion: input.marketingVersion,
    }),
  };
}
