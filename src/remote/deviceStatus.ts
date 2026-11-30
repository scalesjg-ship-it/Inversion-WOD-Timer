import type { RemoteDevice } from './relay/pairing';
import type { RelaySnapshot, RemoteDeviceStatus } from './relay/session';

/**
 * The hub has one snapshot for every controller. The Watch settings pane only
 * cares about watches, and the Phone pane only about phones, so a connected
 * phone must not read as "Watch connected" and a code shown for a phone must
 * not appear on the Watch pane.
 */
export function relaySnapshotFor(
  device: RemoteDevice,
  hub: RelaySnapshot,
  devices: readonly RemoteDeviceStatus[],
  codeFor: RemoteDevice | null,
  configured: boolean,
): RelaySnapshot {
  const mine = devices.filter((item) => item.device === device);
  const code = codeFor === device ? hub.code : null;
  const expiresAt = code ? hub.expiresAt : null;
  const paired = mine.length > 0;
  if (code) return { phase: configured ? 'pairing' : 'unconfigured', code, expiresAt, paired };
  if (mine.some((item) => item.connected)) return { phase: 'connected', code: null, expiresAt: null, paired };
  if (paired) return { phase: configured ? 'reconnecting' : 'unconfigured', code: null, expiresAt: null, paired };
  return { phase: 'off', code: null, expiresAt: null, paired: false };
}

/** Label for one paired controller in the TV list. */
export function deviceLabel(item: Pick<RemoteDeviceStatus, 'device' | 'name' | 'pairingId'>): string {
  const fallback = item.device === 'phone' ? 'Phone' : 'Apple Watch';
  const name = item.name?.trim() || fallback;
  return `${name} · ${item.pairingId.slice(0, 4).toUpperCase()}`;
}

export function deviceConnection(item: Pick<RemoteDeviceStatus, 'connected' | 'via'>): string {
  if (!item.connected) return 'Not connected';
  return item.via === 'lan' ? 'Connected on Wi-Fi' : 'Connected over the internet';
}
