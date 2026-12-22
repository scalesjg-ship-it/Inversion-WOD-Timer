/**
 * Vega shim for upstream expo-modules-core.
 *
 * Amazon's Expo ports for Vega import a few helpers from expo-modules-core
 * (CodedError, UnavailabilityError, EventEmitter, uuid). The upstream package
 * also contains NativeModulesProxy.native.js, which reads react-native's
 * `NativeModules` as soon as it loads. On Vega OS 2.0 (bridgeless) that is a
 * fatal `__fbBatchedBridgeConfig` invariant, so this shim keeps the upstream
 * package out of the Vega bundle entirely. Nothing here touches NativeModules.
 */
export class CodedError extends Error {
  code: string;
  info?: unknown;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}

export class UnavailabilityError extends CodedError {
  constructor(moduleName: string, propertyName: string) {
    super(
      'ERR_UNAVAILABLE',
      'The method or property ' + moduleName + '.' + propertyName + ' is not available on kepler.',
    );
  }
}

type Listener = (...args: unknown[]) => void;

export type EventSubscription = { remove: () => void };

/** Minimal in-JS emitter. No native module, no NativeEventEmitter. */
export class EventEmitter {
  private listeners = new Map<string, Set<Listener>>();

  constructor(_nativeModule?: unknown) {}

  addListener(eventName: string, listener: Listener): EventSubscription {
    let set = this.listeners.get(eventName);
    if (!set) {
      set = new Set();
      this.listeners.set(eventName, set);
    }
    set.add(listener);
    return {
      remove: () => {
        this.listeners.get(eventName)?.delete(listener);
      },
    };
  }

  removeAllListeners(eventName: string): void {
    this.listeners.delete(eventName);
  }

  removeSubscription(subscription: EventSubscription): void {
    subscription.remove();
  }

  emit(eventName: string, ...params: unknown[]): void {
    for (const listener of this.listeners.get(eventName) ?? []) listener(...params);
  }
}

function randomUuidV4(): string {
  const bytes = new Uint8Array(16);
  const c = (globalThis as { crypto?: { getRandomValues?: (a: Uint8Array) => Uint8Array } }).crypto;
  if (c?.getRandomValues) c.getRandomValues(bytes);
  else for (let i = 0; i < 16; i++) bytes[i] = Math.floor(Math.random() * 256);
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return hex.slice(0, 8) + '-' + hex.slice(8, 12) + '-' + hex.slice(12, 16) + '-' + hex.slice(16, 20) + '-' + hex.slice(20);
}

export const uuid = {
  v4: randomUuidV4,
};

export const NativeModulesProxy: Record<string, unknown> = {};

export function requireOptionalNativeModule<T = unknown>(_name: string): T | null {
  return null;
}

export function requireNativeModule(name: string): never {
  throw new UnavailabilityError(name, 'requireNativeModule');
}

export function requireNativeViewManager(_name: string): never {
  throw new UnavailabilityError(_name, 'requireNativeViewManager');
}

export default {
  CodedError,
  UnavailabilityError,
  EventEmitter,
  uuid,
  NativeModulesProxy,
  requireNativeModule,
  requireOptionalNativeModule,
};
