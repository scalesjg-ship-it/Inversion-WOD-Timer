import AsyncStorage from '@react-native-async-storage/async-storage';

import { parseLanEndpoint } from '../lan/framing';
import { parsePairingRecord, type RemotePairing } from '../relay/pairing';

/** The TV this phone controls. One TV per phone. */
export interface PhonePairing extends Pick<RemotePairing, 'pairingId' | 'secret' | 'pairedAt'> {
  /** Last `ip:port` the TV reported for its local-network port. */
  lan?: string;
}

export const PHONE_PAIRING_STORAGE_KEY = 'americana.remote.phone.v1';

export function parsePhonePairing(value: unknown): PhonePairing | null {
  const base = parsePairingRecord(value);
  if (!base) return null;
  const record: PhonePairing = { pairingId: base.pairingId, secret: base.secret, pairedAt: base.pairedAt };
  const lan = (value as Record<string, unknown>).lan;
  if (typeof lan === 'string' && parseLanEndpoint(lan)) record.lan = lan;
  return record;
}

export async function loadPhonePairing(): Promise<PhonePairing | null> {
  try {
    const raw = await AsyncStorage.getItem(PHONE_PAIRING_STORAGE_KEY);
    return raw ? parsePhonePairing(JSON.parse(raw) as unknown) : null;
  } catch {
    return null;
  }
}

export async function savePhonePairing(pairing: PhonePairing): Promise<void> {
  await AsyncStorage.setItem(PHONE_PAIRING_STORAGE_KEY, JSON.stringify(pairing));
}

export async function clearPhonePairing(): Promise<void> {
  await AsyncStorage.removeItem(PHONE_PAIRING_STORAGE_KEY);
}
