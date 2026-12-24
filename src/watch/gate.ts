/**
 * Apple Watch pairing is available on every TV. Phones do not host the code.
 * Apple TV can use the direct DeviceDiscoveryUI link. Every other TV pairs
 * with the 6-digit Supabase Realtime relay code.
 */
export function watchLinkEnabled(platform: { os: string; tv: boolean }): boolean {
  return platform.tv;
}

/** Direct watch link and the system picker exist only on Apple TV. */
export function watchDirectLinkEnabled(platform: { os: string; tv: boolean }): boolean {
  return platform.tv && platform.os === 'ios';
}

/** Pair Apple Watch opens the picker on Apple TV and the 6-digit code everywhere else. */
export function watchPairingPath(appleTv: boolean): 'direct-picker' | 'relay-code' {
  return appleTv ? 'direct-picker' : 'relay-code';
}
