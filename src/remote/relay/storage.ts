import AsyncStorage from '@react-native-async-storage/async-storage';

import {
  PAIRING_STORAGE_KEY,
  PAIRINGS_STORAGE_KEY,
  parsePairingList,
  parsePairingRecord,
  type RemotePairing,
  type WatchPairing,
} from './pairing';

/**
 * Every controller paired with this TV. The first read after an update moves
 * the single watch pairing the old build saved into the list, so a paired
 * watch keeps working without a new code.
 */
export async function loadPairings(): Promise<RemotePairing[]> {
  try {
    const raw = await AsyncStorage.getItem(PAIRINGS_STORAGE_KEY);
    if (raw) return parsePairingList(JSON.parse(raw) as unknown);
    const legacy = await loadWatchPairing();
    if (!legacy) return [];
    await AsyncStorage.setItem(PAIRINGS_STORAGE_KEY, JSON.stringify([legacy]));
    await AsyncStorage.removeItem(PAIRING_STORAGE_KEY);
    return [legacy];
  } catch {
    return [];
  }
}

export async function savePairings(list: readonly RemotePairing[]): Promise<void> {
  await AsyncStorage.setItem(PAIRINGS_STORAGE_KEY, JSON.stringify(list));
}

export async function clearPairings(): Promise<void> {
  await AsyncStorage.multiRemove([PAIRINGS_STORAGE_KEY, PAIRING_STORAGE_KEY]);
}

/** The watch-only build's single record. Read once for migration. */
export async function loadWatchPairing(): Promise<WatchPairing | null> {
  try {
    const raw = await AsyncStorage.getItem(PAIRING_STORAGE_KEY);
    if (!raw) return null;
    return parsePairingRecord(JSON.parse(raw) as unknown);
  } catch {
    return null;
  }
}

export async function saveWatchPairing(pairing: WatchPairing): Promise<void> {
  await AsyncStorage.setItem(PAIRING_STORAGE_KEY, JSON.stringify(pairing));
}

export async function clearWatchPairing(): Promise<void> {
  await AsyncStorage.removeItem(PAIRING_STORAGE_KEY);
}
