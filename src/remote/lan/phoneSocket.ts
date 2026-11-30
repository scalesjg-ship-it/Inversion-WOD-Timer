import { loadTcpSocket } from '../../branding/lan/lanServer';
import type { LanSocket, LanSocketListener } from '../phone/client';

import { encodeFrame, LineDecoder } from './framing';

type ClientSocket = {
  on(event: 'data', listener: (data: Uint8Array | string) => void): void;
  on(event: 'error' | 'close' | 'timeout', listener: () => void): void;
  write(data: Uint8Array): void;
  destroy(): void;
  setTimeout(ms: number): void;
};

/** A phone-side TCP socket to the TV's remote port. Returns at once; the listener reports the outcome. */
export function connectLanSocket(host: string, port: number, listener: LanSocketListener): LanSocket {
  let socket: ClientSocket | null = null;
  let finished = false;
  let cancelled = false;
  const decoder = new LineDecoder();
  const finish = () => {
    if (finished) return;
    finished = true;
    listener.closed();
  };
  void loadTcpSocket()
    .then((TcpSocket) => {
      if (cancelled) {
        finish();
        return;
      }
      const created = TcpSocket.createConnection({ host, port, connectTimeout: 3000 }, () => {
        if (!finished) listener.connected();
      }) as unknown as ClientSocket;
      socket = created;
      created.on('data', (data) => {
        if (finished) return;
        for (const payload of decoder.push(data)) listener.message(payload);
        if (decoder.overflowed) created.destroy();
      });
      created.on('error', () => {
        created.destroy();
        finish();
      });
      created.on('close', finish);
      created.setTimeout(70_000);
      created.on('timeout', () => created.destroy());
    })
    .catch(() => finish());
  return {
    send: (payload) => {
      if (finished || !socket) return;
      const frame = encodeFrame(payload);
      if (!frame) return;
      try {
        socket.write(frame);
      } catch {
        socket.destroy();
      }
    },
    close: () => {
      cancelled = true;
      if (socket) socket.destroy();
      else finish();
    },
  };
}
