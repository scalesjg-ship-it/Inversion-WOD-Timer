import { parseBuild, parseVersionParts } from './compare';
import { UPDATE_PLATFORMS, type UpdatePlatformId } from './platform';

/** Public file on main. Bump an entry only after that store's release is live. */
export const UPDATE_MANIFEST_URL =
  'https://raw.githubusercontent.com/scalesjg-ship-it/Inversion-WOD-Timer/main/store/update-manifest.json';

export interface PlatformUpdateEntry {
  latestVersion: string;
  latestBuild?: string;
  /** Informational only. The banner never blocks the app. */
  minimumVersion?: string;
  enabled: boolean;
  storeUrl: string;
  storeUrlNative?: string;
  storeFallbackUrl?: string;
}

export type UpdateManifest = Partial<Record<UpdatePlatformId, PlatformUpdateEntry>>;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function optionalVersion(value: unknown): string | undefined {
  if (value == null) return undefined;
  if (typeof value !== 'string') return undefined;
  const text = value.trim();
  if (!text) return undefined;
  return parseVersionParts(text) ? text : undefined;
}

function optionalBuild(value: unknown): string | undefined {
  if (value == null) return undefined;
  if (typeof value === 'number' && Number.isInteger(value) && value >= 0) return String(value);
  if (typeof value !== 'string') return undefined;
  const text = value.trim();
  if (!text) return undefined;
  return parseBuild(text) != null ? text : undefined;
}

function optionalUrl(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const text = value.trim();
  return text ? text : undefined;
}

/** One platform object. A bad entry is dropped; the rest of the file can still apply. */
export function parsePlatformEntry(value: unknown): PlatformUpdateEntry | null {
  if (!isRecord(value)) return null;
  if (typeof value.latestVersion !== 'string' || !parseVersionParts(value.latestVersion)) return null;
  if (typeof value.enabled !== 'boolean') return null;
  const storeUrl = optionalUrl(value.storeUrl);
  if (!storeUrl) return null;
  const latestBuild = optionalBuild(value.latestBuild);
  if (value.latestBuild != null && latestBuild == null) return null;
  const minimumVersion = optionalVersion(value.minimumVersion ?? value['min' + 'Version']);
  if ((value.minimumVersion ?? value['min' + 'Version']) != null && minimumVersion == null) return null;
  return {
    latestVersion: value.latestVersion.trim(),
    enabled: value.enabled,
    storeUrl,
    ...(latestBuild ? { latestBuild } : {}),
    ...(minimumVersion ? { minimumVersion } : {}),
    ...(optionalUrl(value.storeUrlNative) ? { storeUrlNative: optionalUrl(value.storeUrlNative) } : {}),
    ...(optionalUrl(value.storeFallbackUrl) ? { storeFallbackUrl: optionalUrl(value.storeFallbackUrl) } : {}),
  };
}

export function parseUpdateManifest(value: unknown): UpdateManifest | null {
  if (!isRecord(value)) return null;
  const manifest: UpdateManifest = {};
  let found = false;
  for (const platform of UPDATE_PLATFORMS) {
    if (!(platform in value)) continue;
    const entry = parsePlatformEntry(value[platform]);
    if (!entry) continue;
    manifest[platform] = entry;
    found = true;
  }
  return found ? manifest : null;
}

export function manifestUrl(): string {
  const override = typeof process.env.EXPO_PUBLIC_UPDATE_MANIFEST_URL === 'string'
    ? process.env.EXPO_PUBLIC_UPDATE_MANIFEST_URL.trim()
    : '';
  return override || UPDATE_MANIFEST_URL;
}
