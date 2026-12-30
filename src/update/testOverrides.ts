export interface UpdateCheckOverride {
  installedVersion?: string;
  installedBuild?: string;
  latestVersion?: string;
  latestBuild?: string;
}

export function updateCheckTestEnabled(): boolean {
  return process.env.EXPO_PUBLIC_UPDATE_CHECK_TEST === '1';
}

function firstParam(params: URLSearchParams, key: string): string | undefined {
  const value = params.get(key)?.trim();
  return value ? value : undefined;
}

function queryParams(url: string): URLSearchParams {
  const query = url.split('?')[1]?.split('#')[0] ?? '';
  return new URLSearchParams(query);
}

/** Simulator smoke only. Production builds leave EXPO_PUBLIC_UPDATE_CHECK_TEST unset. */
export function parseUpdateCheckOverride(url: string | null | undefined): UpdateCheckOverride | null {
  if (!updateCheckTestEnabled() || !url) return null;
  const params = queryParams(url);
  const installedVersion = firstParam(params, 'updateInstalled');
  const latestVersion = firstParam(params, 'updateLatest');
  const installedBuild = firstParam(params, 'updateInstalledBuild');
  const latestBuild = firstParam(params, 'updateLatestBuild');
  if (!installedVersion && !latestVersion && !installedBuild && !latestBuild) return null;
  return { installedVersion, installedBuild, latestVersion, latestBuild };
}
