import { manifestUrl, parseUpdateManifest, type UpdateManifest } from './manifest';
import { shouldFetchLiveUpdateManifest } from './testOverrides';

const FETCH_MS = 8000;

export async function fetchUpdateManifest(
  fetcher: typeof fetch = fetch,
  url: string = manifestUrl(),
): Promise<UpdateManifest | null> {
  if (!shouldFetchLiveUpdateManifest()) return null;
  const controller = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = setTimeout(() => controller?.abort(), FETCH_MS);
  try {
    const response = await fetcher(url, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller?.signal,
    });
    if (!response.ok) return null;
    const body: unknown = await response.json();
    return parseUpdateManifest(body);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
