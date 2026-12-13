import AsyncStorage from '@react-native-async-storage/async-storage';

import type { ReviewRecord } from './eligibility';

export const REVIEW_STORAGE_KEY = 'americana.review.v1';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Drop a corrupt blob so the next launch can start the clock cleanly. */
export function sanitizeReviewRecord(value: unknown): ReviewRecord | null {
  if (!isRecord(value)) return null;
  const first = value.firstLaunchAt;
  if (typeof first !== 'number' || !Number.isFinite(first) || first <= 0) return null;
  const sessions = value.completedSessions;
  const completedSessions =
    typeof sessions === 'number' && Number.isInteger(sessions) && sessions >= 0 && sessions <= 1_000_000
      ? sessions
      : 0;
  const version = value.lastPromptedVersion;
  const lastPromptedVersion = typeof version === 'string' && version.length > 0 && version.length <= 32 ? version : null;
  return { firstLaunchAt: first, completedSessions, lastPromptedVersion };
}

export async function loadReviewRecord(): Promise<ReviewRecord | null> {
  try {
    const raw = await AsyncStorage.getItem(REVIEW_STORAGE_KEY);
    if (!raw) return null;
    return sanitizeReviewRecord(JSON.parse(raw) as unknown);
  } catch {
    return null;
  }
}

export async function saveReviewRecord(record: ReviewRecord): Promise<void> {
  const clean = sanitizeReviewRecord(record);
  if (!clean) return;
  await AsyncStorage.setItem(REVIEW_STORAGE_KEY, JSON.stringify(clean));
}
