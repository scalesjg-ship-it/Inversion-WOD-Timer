import AsyncStorage from '@react-native-async-storage/async-storage';

import { parseLanEndpoint } from '../lan/framing';
import { parsePairingRecord, type RemotePairing } from '../relay/pairing';

/**
 * One TV this phone controls. The phone keeps a list of these.
 * A record saved by the single-TV build is the same shape, without `name`.
 */
export interface PhonePairing extends Pick<RemotePairing, 'pairingId' | 'secret' | 'pairedAt'> {
  /** Last `ip:port` the TV reported for its local-network port. */
  lan?: string;
  /** Gym name the TV last sent. Absent until the first state line. */
  name?: string;
}

/** The single pairing the first phone build saved. Read once, then moved into the list. */
export const PHONE_PAIRING_STORAGE_KEY = 'americana.remote.phone.v1';
/** Every TV this phone controls, newest format. */
export const PHONE_TVS_STORAGE_KEY = 'americana.remote.phone.tvs.v1';
/** A gym floor. More than this and the list is the first ones stored. */
export const MAX_PHONE_TVS = 6;

export function parsePhonePairing(value: unknown): PhonePairing | null {
  const base = parsePairingRecord(value);
  if (!base) return null;
  const record: PhonePairing = { pairingId: base.pairingId, secret: base.secret, pairedAt: base.pairedAt };
  const raw = value as Record<string, unknown>;
  if (typeof raw.lan === 'string' && parseLanEndpoint(raw.lan)) record.lan = raw.lan;
  if (typeof raw.name === 'string') {
    const name = raw.name.trim();
    if (name.length > 0 && name.length <= 40) record.name = name;
  }
  return record;
}

/**
 * The saved list. A bare object is the single pairing an older install wrote,
 * so that phone keeps its TV without pairing again.
 */
export function parsePhoneTvList(value: unknown): PhonePairing[] {
  if (Array.isArray(value)) {
    const out: PhonePairing[] = [];
    for (const item of value) {
      const record = parsePhonePairing(item);
      if (!record || out.some((existing) => existing.pairingId === record.pairingId)) continue;
      out.push(record);
    }
    return out.slice(0, MAX_PHONE_TVS);
  }
  const one = parsePhonePairing(value);
  return one ? [one] : [];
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

export async function loadPhoneTvs(): Promise<PhonePairing[]> {
  try {
    const raw = await AsyncStorage.getItem(PHONE_TVS_STORAGE_KEY);
    if (raw) return parsePhoneTvList(JSON.parse(raw) as unknown);
    const legacy = await loadPhonePairing();
    if (!legacy) return [];
    const list = [legacy];
    await savePhoneTvs(list);
    await AsyncStorage.removeItem(PHONE_PAIRING_STORAGE_KEY);
    return list;
  } catch {
    return [];
  }
}

export async function savePhoneTvs(tvs: readonly PhonePairing[]): Promise<void> {
  await AsyncStorage.setItem(PHONE_TVS_STORAGE_KEY, JSON.stringify(tvs.slice(0, MAX_PHONE_TVS)));
}

export async function clearPhoneTvs(): Promise<void> {
  await AsyncStorage.multiRemove([PHONE_TVS_STORAGE_KEY, PHONE_PAIRING_STORAGE_KEY]);
}
