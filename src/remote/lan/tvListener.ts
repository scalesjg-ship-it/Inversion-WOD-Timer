import { loadTcpSocket, type TcpSocketModule } from '../../branding/lan/lanServer';
import type { LanPeer, LanPeerHandle } from '../relay/session';

import { encodeFrame, LineDecoder, REMOTE_LAN_PORT } from './framing';

export interface RemoteListener {
  port: number;
  close: () => void;
}

/** Phones talking to one TV at once. Each phone keeps one socket. */
const MAX_PEERS = 8;
/** A phone pings every 20 s. A silent socket is a phone that left. */
const IDLE_MS = 70_000;

type ConnectedSocket = {
  on(event: 'data', listener: (data: Uint8Array | string) => void): void;
  on(event: 'error' | 'close' | 'timeout', listener: () => void): void;
  write(data: Uint8Array): void;
  destroy(): void;
  setTimeout(ms: number): void;
};

type Server = ReturnType<TcpSocketModule['createServer']>;

/**
 * The TV's remote-control port. Plain TCP carrying signed newline-delimited JSON.
 * Every frame after the handshake is HMAC-signed with that phone's pairing
 * secret, and the handshake itself needs the QR token, so the port being open
 * on the gym Wi-Fi does not let anyone else drive the clock.
 */
export async function startRemoteListener(onPeer: (peer: LanPeer) => LanPeerHandle): Promise<RemoteListener> {
  const TcpSocket = await loadTcpSocket();
  const sockets = new Set<ConnectedSocket>();
  const accept = (raw: unknown) => {
    const socket = raw as ConnectedSocket;
    if (sockets.size >= MAX_PEERS) {
      socket.destroy();
      return;
    }
    sockets.add(socket);
    const decoder = new LineDecoder();
    let open = true;
    const peer: LanPeer = {
      send: (payload) => {
        if (!open) return;
        const frame = encodeFrame(payload);
        if (!frame) return;
        try {
          socket.write(frame);
        } catch {
          socket.destroy();
        }
      },
      close: () => {
        if (!open) return;
        socket.destroy();
      },
    };
    const handle = onPeer(peer);
    const finish = () => {
      if (!open) return;
      open = false;
      sockets.delete(socket);
      handle.closed();
    };
    socket.on('data', (data) => {
      if (!open) return;
      for (const payload of decoder.push(data)) handle.receive(payload);
      if (decoder.overflowed) socket.destroy();
    });
    socket.on('error', () => {
      socket.destroy();
      finish();
    });
    socket.on('close', finish);
    socket.setTimeout(IDLE_MS);
    socket.on('timeout', () => socket.destroy());
  };

  const listen = (port: number) =>
    new Promise<{ server: Server; port: number }>((resolve, reject) => {
      const server = TcpSocket.createServer({ noDelay: true }, accept);
      let settled = false;
      const fail = (error: unknown) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        try {
          server.close();
        } catch {
          // Never opened.
        }
        reject(error instanceof Error ? error : new Error('The TV could not open a port on the local network.'));
      };
      const timer = setTimeout(() => fail(new Error('The TV could not open a port on the local network.')), 8000);
      server.once('error', fail);
      server.listen({ port, host: '0.0.0.0', reuseAddress: true }, () => {
        if (settled) return;
        const bound = server.address()?.port;
        if (!bound) {
          fail(new Error('The TV could not open a port on the local network.'));
          return;
        }
        settled = true;
        clearTimeout(timer);
        resolve({ server, port: bound });
      });
    });

  let opened: { server: Server; port: number };
  try {
    opened = await listen(REMOTE_LAN_PORT);
  } catch {
    // Another app has the fixed port. A random one still works for this run;
    // the phone learns it from the next state message over the relay.
    opened = await listen(0);
  }
  return {
    port: opened.port,
    close: () => {
      for (const socket of sockets) socket.destroy();
      sockets.clear();
      opened.server.close();
    },
  };
}
