import type { LogoTransferSession } from './session';

export type LanServer = {
  port: number;
  close: () => void;
};

/**
 * Kept identical to lanServer.ts so callers can catch it by class.
 */
export class LanListenerUnavailableError extends Error {
  constructor() {
    super('This TV cannot open a Wi-Fi link for a logo. Paste an https image link below to save one on this TV.');
    this.name = 'LanListenerUnavailableError';
  }
}

export type TcpSocketModule = typeof import('react-native-tcp-socket').default;

/**
 * Vega OS 2.0 runs bridgeless React Native. Reading react-native's
 * `NativeModules` loads BatchedBridge/NativeModules, which fails its
 * `__fbBatchedBridgeConfig` invariant. Metro reports that module-load failure
 * as a fatal error, so the try/catch in lanServer.ts cannot catch it and the
 * app aborts (SIGABRT) right after the splash. Vega v1 has no TCP server
 * anyway, so this file never touches NativeModules and reports the listener as
 * unavailable, which every caller already handles.
 */
export async function loadTcpSocket(): Promise<TcpSocketModule> {
  throw new LanListenerUnavailableError();
}

export async function readRouteLanAddress(): Promise<string> {
  throw new LanListenerUnavailableError();
}

export async function startLanServer(_session: LogoTransferSession): Promise<LanServer> {
  throw new LanListenerUnavailableError();
}
