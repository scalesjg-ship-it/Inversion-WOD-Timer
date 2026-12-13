import Constants from 'expo-constants';
import { AppState, Platform } from 'react-native';

import {
  planReview,
  reviewDelayMs,
  touchFirstLaunch,
  withPromptedVersion,
  type ReviewTrigger,
} from './eligibility';
import { loadReviewRecord, saveReviewRecord } from './storage';

type StoreReviewModule = typeof import('expo-store-review');

/** iPhone only. tvOS reports `ios` too, and the sheet is not for the TV or the watch. */
function iphone(): boolean {
  return Platform.OS === 'ios' && !Platform.isTV;
}

export function marketingVersion(): string {
  const version = Constants.expoConfig?.version;
  return typeof version === 'string' ? version : '';
}

let tail: Promise<void> = Promise.resolve();

function enqueue(task: () => Promise<void>): void {
  tail = tail.then(task).catch(() => undefined);
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

/**
 * expo-store-review's podspec is iOS-only and its native entry calls
 * requireNativeModule. A top-level import crashes Apple TV, where Platform.OS
 * is still ios. Load it only after the iPhone gate.
 * See src/tv/tvosImports.test.mjs.
 */
async function loadStoreReview(): Promise<StoreReviewModule | null> {
  if (!iphone()) return null;
  try {
    return await import('expo-store-review');
  } catch {
    return null;
  }
}

/** Write the first-launch clock if this install does not have one. Never prompts. */
export function rememberReviewInstall(): void {
  if (!iphone()) return;
  enqueue(async () => {
    const current = await loadReviewRecord();
    if (current) return;
    await saveReviewRecord(touchFirstLaunch(null, Date.now()));
  });
}

async function consider(trigger: ReviewTrigger, stillThere: () => boolean): Promise<void> {
  if (!iphone()) return;
  const now = Date.now();
  const version = marketingVersion();
  const current = await loadReviewRecord();
  const planned = planReview({
    record: current,
    trigger,
    now,
    os: Platform.OS,
    tv: Platform.isTV === true,
    marketingVersion: version,
  });
  if (
    !current ||
    current.firstLaunchAt !== planned.record.firstLaunchAt ||
    current.completedSessions !== planned.record.completedSessions ||
    current.lastPromptedVersion !== planned.record.lastPromptedVersion
  ) {
    await saveReviewRecord(planned.record);
  }
  if (!planned.prompt) return;
  await wait(reviewDelayMs(trigger));
  if (!stillThere() || !iphone() || AppState.currentState !== 'active') return;
  const latest = await loadReviewRecord();
  if (!latest || latest.lastPromptedVersion === version) return;
  const storeReview = await loadStoreReview();
  if (!storeReview) return;
  if (!(await storeReview.isAvailableAsync())) return;
  if (!(await storeReview.hasAction())) return;
  if (!stillThere() || AppState.currentState !== 'active') return;
  try {
    await storeReview.requestReview();
  } catch {
    return;
  }
  await saveReviewRecord(withPromptedVersion(latest, version));
}

/**
 * A workout or round set that the phone started has reached finished.
 * `stillThere` turns false when that finish screen goes away, so the sheet
 * does not land on top of the next countdown.
 */
export function noteCompletedPhoneSession(stillThere: () => boolean): void {
  if (!iphone()) return;
  enqueue(() => consider('session', stillThere));
}

/**
 * A phone-to-TV branding send succeeded. The logo transfer in this app
 * completes on the TV, so nothing here calls this yet. The eligibility
 * path is the same one a phone-side success should use.
 */
export function noteBrandingSent(stillThere: () => boolean = () => true): void {
  if (!iphone()) return;
  enqueue(() => consider('branding', stillThere));
}
