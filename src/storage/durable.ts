/**
 * Small gym documents on Apple TV.
 *
 * AsyncStorage 2.2.0 writes tvOS files under NSCachesDirectory, and the system
 * may delete that directory when the app is closed. NSUserDefaults is the
 * persistent store for these short JSON documents. Phones and Fire TV keep
 * AsyncStorage. The logo image is not one of these documents: a phone can
 * send it again.
 */

export interface StringStore {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
}

export type MigrationStatus = 'empty' | 'already' | 'copied' | 'kept-source';

export interface MigrationResult {
  status: MigrationStatus;
  /** Set when the caches copy is still the only readable document. */
  reason?: 'unreadable' | 'mismatch';
}

function readableJson(value: string | null): value is string {
  if (value == null) return false;
  try {
    JSON.parse(value);
    return true;
  } catch {
    return false;
  }
}

/**
 * Copy one key from the caches store into the persistent store.
 * The caches copy is removed only after the new copy reads back as the same
 * JSON. A second call does not write over a document that is already there.
 */
export async function migrateDocument(
  key: string,
  source: StringStore,
  target: StringStore,
  prepare?: (raw: string) => string,
): Promise<MigrationResult> {
  let current: string | null;
  try {
    current = await target.getItem(key);
  } catch {
    return { status: 'kept-source', reason: 'unreadable' };
  }

  if (current != null) {
    let confirmed: string | null;
    try {
      confirmed = await target.getItem(key);
    } catch {
      return { status: 'kept-source', reason: 'unreadable' };
    }
    if (confirmed !== current || !readableJson(confirmed)) {
      return { status: 'kept-source', reason: 'unreadable' };
    }
    try {
      await source.removeItem(key);
    } catch {
      // The persistent copy is already verified. A leftover caches copy can be removed next launch.
    }
    return { status: 'already' };
  }

  let original: string | null;
  try {
    original = await source.getItem(key);
  } catch {
    return { status: 'kept-source', reason: 'unreadable' };
  }
  if (original == null) return { status: 'empty' };

  let payload = original;
  if (prepare) {
    try {
      payload = prepare(original);
    } catch {
      return { status: 'kept-source', reason: 'unreadable' };
    }
  }
  if (!readableJson(payload)) return { status: 'kept-source', reason: 'unreadable' };

  try {
    await target.setItem(key, payload);
  } catch {
    return { status: 'kept-source', reason: 'unreadable' };
  }

  let readBack: string | null;
  try {
    readBack = await target.getItem(key);
  } catch {
    return { status: 'kept-source', reason: 'unreadable' };
  }
  if (readBack !== payload || !readableJson(readBack)) {
    try {
      await target.removeItem(key);
    } catch {
      // A bad write that cannot be cleared still must not cost the caches copy.
    }
    return { status: 'kept-source', reason: 'mismatch' };
  }

  try {
    await source.removeItem(key);
  } catch {
    return { status: 'copied' };
  }
  return { status: 'copied' };
}

/** Read through the phone store, or the tvOS store after a verified migration. */
export async function readThrough(
  key: string,
  tv: boolean,
  asyncStore: StringStore,
  defaultsStore: StringStore,
  prepare?: (raw: string) => string,
): Promise<string | null> {
  if (!tv) return asyncStore.getItem(key);
  await migrateDocument(key, asyncStore, defaultsStore, prepare);
  return defaultsStore.getItem(key);
}

/** Write to the phone store, or to tvOS defaults after migration. Never to both. */
export async function writeThrough(
  key: string,
  value: string,
  tv: boolean,
  asyncStore: StringStore,
  defaultsStore: StringStore,
  prepare?: (raw: string) => string,
): Promise<void> {
  if (!tv) {
    await asyncStore.setItem(key, value);
    return;
  }
  await migrateDocument(key, asyncStore, defaultsStore, prepare);
  const payload = prepare ? prepare(value) : value;
  await defaultsStore.setItem(key, payload);
}

/** Branding saved on Apple TV keeps the gym and colours, not the logo image. */
export function brandingWithoutLogo(raw: string): string {
  const parsed: unknown = JSON.parse(raw);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return raw;
  if (!('logoUri' in parsed) || parsed.logoUri == null) return raw;
  return JSON.stringify({ ...parsed, logoUri: null });
}
