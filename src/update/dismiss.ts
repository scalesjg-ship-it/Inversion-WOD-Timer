import { readDocument, writeDocument } from '../storage/documents';
import { isUpdatePlatformId, type UpdatePlatformId } from './platform';

export const UPDATE_DISMISS_STORAGE_KEY = 'americana.update.dismissed.v1';

export type DismissedUpdates = Partial<Record<UpdatePlatformId, string>>;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function sanitizeDismissed(value: unknown): DismissedUpdates {
  if (!isRecord(value)) return {};
  const next: DismissedUpdates = {};
  for (const [key, version] of Object.entries(value)) {
    if (!isUpdatePlatformId(key)) continue;
    if (typeof version !== 'string' || !version.trim()) continue;
    next[key] = version.trim();
  }
  return next;
}

export async function loadDismissedUpdates(): Promise<DismissedUpdates> {
  try {
    const raw = await readDocument(UPDATE_DISMISS_STORAGE_KEY);
    if (!raw) return {};
    return sanitizeDismissed(JSON.parse(raw) as unknown);
  } catch {
    return {};
  }
}

export async function dismissUpdate(platform: UpdatePlatformId, latestVersion: string): Promise<DismissedUpdates> {
  const current = await loadDismissedUpdates();
  const next = { ...current, [platform]: latestVersion.trim() };
  try {
    await writeDocument(UPDATE_DISMISS_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // A failed write still hides the banner for this session.
  }
  return next;
}
