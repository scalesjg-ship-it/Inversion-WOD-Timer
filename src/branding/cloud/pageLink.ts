/**
 * Phone-page Realtime client for the hosted Vega logo upload.
 * Supabase drops idle sockets after about a minute, which is shorter than
 * picking a photo, so this link heartbeats, rejoins, and waits for a live
 * channel before a send.
 */

export const PAGE_HEARTBEAT_MS = 20_000;
export const PAGE_JOIN_WAIT_MS = 8_000;

export interface PageSocket {
  readyState: number;
  send: (data: string) => void;
  close: () => void;
  onopen: ((event: unknown) => void) | null;
  onmessage: ((event: { data: unknown }) => void) | null;
  onerror: ((event: unknown) => void) | null;
  onclose: ((event: unknown) => void) | null;
}

export interface PageLink {
  joined: () => boolean;
  send: (payload: unknown) => void;
  ensureJoined: (timeoutMs?: number) => Promise<void>;
  close: () => void;
}

const OPEN = 1;

export function createLogoPageLink(options: {
  url: string;
  topic: string;
  anonKey: string;
  hello: Record<string, unknown>;
  openSocket: (url: string) => PageSocket;
  onPayload: (payload: Record<string, unknown>) => void;
  heartbeatMs?: number;
  reconnectMs?: number;
  schedule?: (ms: number, fn: () => void) => { cancel: () => void };
}): PageLink {
  const heartbeatMs = options.heartbeatMs ?? PAGE_HEARTBEAT_MS;
  const reconnectMs = options.reconnectMs ?? 800;
  const schedule =
    options.schedule ??
    ((ms, fn) => {
      const id = setTimeout(fn, ms);
      return { cancel: () => clearTimeout(id) };
    });

  let socket: PageSocket | null = null;
  let joined = false;
  let closed = false;
  let ref = 1;
  let joinRef = '1';
  let heart: { cancel: () => void } | null = null;
  let reconnectTimer: { cancel: () => void } | null = null;
  const waiters: { resolve: () => void; reject: (error: Error) => void; timer: { cancel: () => void } }[] = [];

  const nextRef = () => {
    ref += 1;
    return String(ref);
  };

  const stopHeart = () => {
    heart?.cancel();
    heart = null;
  };

  const rejectWaiters = (message: string) => {
    while (waiters.length > 0) {
      const waiter = waiters.pop();
      waiter?.timer.cancel();
      waiter?.reject(new Error(message));
    }
  };

  const resolveWaiters = () => {
    while (waiters.length > 0) {
      const waiter = waiters.pop();
      waiter?.timer.cancel();
      waiter?.resolve();
    }
  };

  const sendFrame = (frame: unknown) => {
    if (!socket || socket.readyState !== OPEN) {
      throw new Error('socket-closed');
    }
    socket.send(JSON.stringify(frame));
  };

  const join = () => {
    joinRef = nextRef();
    sendFrame({
      topic: options.topic,
      event: 'phx_join',
      payload: {
        config: { broadcast: { ack: false, self: false }, presence: { enabled: false }, private: false },
        access_token: options.anonKey,
      },
      ref: joinRef,
      join_ref: joinRef,
    });
  };

  const connect = () => {
    if (closed) return;
    joined = false;
    stopHeart();
    try {
      socket?.close();
    } catch {
      // The previous socket is already gone.
    }
    const next = options.openSocket(options.url);
    socket = next;
    next.onopen = () => {
      if (closed || socket !== next) return;
      try {
        join();
      } catch {
        drop();
      }
    };
    next.onmessage = (event) => {
      if (closed || socket !== next || typeof event.data !== 'string') return;
      let frame: { event?: unknown; ref?: unknown; payload?: unknown };
      try {
        frame = JSON.parse(event.data) as { event?: unknown; ref?: unknown; payload?: unknown };
      } catch {
        return;
      }
      if (frame.event === 'phx_reply' && String(frame.ref ?? '') === joinRef) {
        const status =
          frame.payload && typeof frame.payload === 'object' && frame.payload !== null && 'status' in frame.payload
            ? (frame.payload as { status?: unknown }).status
            : null;
        if (status !== 'ok') {
          drop();
          return;
        }
        joined = true;
        stopHeart();
        heart = schedule(heartbeatMs, beat);
        resolveWaiters();
        try {
          send(options.hello);
        } catch {
          drop();
        }
        return;
      }
      const payload =
        frame.payload && typeof frame.payload === 'object' && frame.payload !== null && 'payload' in frame.payload
          ? (frame.payload as { payload?: unknown }).payload
          : frame.payload;
      if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return;
      options.onPayload(payload as Record<string, unknown>);
    };
    next.onerror = () => {
      if (socket === next) drop();
    };
    next.onclose = () => {
      if (socket === next) drop();
    };
  };

  const beat = () => {
    if (closed || !joined) return;
    try {
      sendFrame({ topic: 'phoenix', event: 'heartbeat', payload: {}, ref: nextRef() });
    } catch {
      drop();
      return;
    }
    heart = schedule(heartbeatMs, beat);
  };

  const drop = () => {
    if (closed) return;
    joined = false;
    stopHeart();
    socket = null;
    if (reconnectTimer) return;
    reconnectTimer = schedule(reconnectMs, () => {
      reconnectTimer = null;
      connect();
    });
  };

  const send = (payload: unknown) => {
    sendFrame({
      topic: options.topic,
      event: 'broadcast',
      payload: { type: 'broadcast', event: 'americana', payload },
      ref: nextRef(),
      join_ref: joinRef,
    });
  };

  connect();

  return {
    joined: () => joined && socket?.readyState === OPEN,
    send,
    ensureJoined(timeoutMs = PAGE_JOIN_WAIT_MS) {
      if (joined && socket?.readyState === OPEN) return Promise.resolve();
      if (closed) return Promise.reject(new Error('closed'));
      if (!socket) connect();
      return new Promise((resolve, reject) => {
        const timer = schedule(timeoutMs, () => {
          const index = waiters.findIndex((waiter) => waiter.resolve === resolve);
          if (index >= 0) waiters.splice(index, 1);
          reject(new Error('join-timeout'));
        });
        waiters.push({ resolve, reject, timer });
      });
    },
    close() {
      closed = true;
      joined = false;
      stopHeart();
      reconnectTimer?.cancel();
      reconnectTimer = null;
      rejectWaiters('closed');
      try {
        socket?.close();
      } catch {
        // Already closed.
      }
      socket = null;
    },
  };
}
