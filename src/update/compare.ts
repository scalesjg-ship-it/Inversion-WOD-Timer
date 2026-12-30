/** Dotted marketing versions such as `1.0.10`. Extra labels are rejected. */
const VERSION_PATTERN = /^\d+(?:\.\d+)*$/;
/** Store build / versionCode / CFBundleVersion. Digits only. */
const BUILD_PATTERN = /^\d+$/;

export interface InstalledVersion {
  version: string;
  build: string;
}

export interface LatestVersion {
  latestVersion: string;
  latestBuild?: string;
}

export function parseVersionParts(value: string): number[] | null {
  const text = value.trim();
  if (!VERSION_PATTERN.test(text)) return null;
  const parts = text.split('.').map((part) => Number(part));
  if (parts.some((part) => !Number.isInteger(part) || part < 0)) return null;
  return parts;
}

export function parseBuild(value: string): number | null {
  const text = value.trim();
  if (!BUILD_PATTERN.test(text)) return null;
  const build = Number(text);
  if (!Number.isInteger(build) || build < 0) return null;
  return build;
}

/** Negative when `left` is older, 0 when equal, positive when newer. Null if either side is malformed. */
export function compareVersions(left: string, right: string): number | null {
  const a = parseVersionParts(left);
  const b = parseVersionParts(right);
  if (!a || !b) return null;
  const length = Math.max(a.length, b.length);
  for (let index = 0; index < length; index += 1) {
    const delta = (a[index] ?? 0) - (b[index] ?? 0);
    if (delta !== 0) return delta < 0 ? -1 : 1;
  }
  return 0;
}

export function compareBuilds(left: string, right: string): number | null {
  const a = parseBuild(left);
  const b = parseBuild(right);
  if (a == null || b == null) return null;
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

/**
 * True only when the installed app is older than the live store version.
 * Equal marketing versions compare optional build numbers. A newer install,
 * a malformed version, or a missing installed version is not outdated.
 */
export function isInstalledOutdated(installed: InstalledVersion, latest: LatestVersion): boolean {
  const versionOrder = compareVersions(installed.version, latest.latestVersion);
  if (versionOrder == null) return false;
  if (versionOrder < 0) return true;
  if (versionOrder > 0) return false;
  const latestBuild = latest.latestBuild?.trim() ?? '';
  if (!latestBuild) return false;
  const buildOrder = compareBuilds(installed.build, latestBuild);
  return buildOrder != null && buildOrder < 0;
}
