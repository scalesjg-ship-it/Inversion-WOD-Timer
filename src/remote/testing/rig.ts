/**
 * In-memory transports for remote-control tests. Nothing here ships in a code path.
 *
 * - `Bus` is Supabase Realtime broadcast: one channel name, every other member
 *   gets the payload (`self: false`), nothing is stored.
 * - `LanNet` connects a phone socket to a TV's `acceptLan` when the address matches.
 * - Everything is queued and runs on `flush()`, so a callback never fires
 *   before the caller has its link object, as on a real socket.
 */

import type { LanSocket, LanSocketListener } from '../phone/client';
import type { RealtimeListener } from '../relay/realtime';
import type { LanPeer, LanPeerHandle, RelayLink } from '../relay/session';

export class Clock {
  now = 1_700_000_000_000;
  private timers: { at: number; fn: () => void; cancelled: boolean }[] = [];

  schedule = (ms: number, fn: () => void) => {
    const timer = { at: this.now + ms, fn, cancelled: false };
    this.timers.push(timer);
    return {
      cancel: () => {
        timer.cancelled = true;
      },
    };
  };

  /** Move time forward, running due timers in order. */
  advance(ms: number, flush?: () => void): void {
    const end = this.now + ms;
    for (;;) {
      const due = this.timers
        .filter((timer) => !timer.cancelled && timer.at <= end)
        .sort((left, right) => left.at - right.at)[0];
      if (!due) break;
      due.cancelled = true;
      this.now = Math.max(this.now, due.at);
      due.fn();
      flush?.();
    }
    this.now = end;
  }
}

export class Queue {
  private tasks: (() => void)[] = [];
  push(task: () => void): void {
    this.tasks.push(task);
  }
  flush(): void {
    let guard = 0;
    while (this.tasks.length > 0) {
      guard += 1;
      if (guard > 10_000) throw new Error('queue did not settle');
      this.tasks.shift()?.();
    }
  }
}

interface Member {
  listener: RealtimeListener;
  open: boolean;
}

export class Bus {
  channels = new Map<string, Set<Member>>();
  /** Every payload sent, for assertions. */
  log: { channel: string; payload: unknown }[] = [];
  down = false;

  constructor(private readonly queue: Queue) {}

  open = (channel: string, listener: RealtimeListener): RelayLink => {
    const member: Member = { listener, open: true };
    if (this.down) {
      this.queue.push(() => listener.closed());
      return { send: () => undefined, close: () => undefined };
    }
    const set = this.channels.get(channel) ?? new Set<Member>();
    this.channels.set(channel, set);
    set.add(member);
    this.queue.push(() => {
      if (member.open) listener.joined();
    });
    return {
      send: (payload) => {
        if (!member.open) return;
        this.log.push({ channel, payload });
        const copy = JSON.parse(JSON.stringify(payload)) as unknown;
        for (const other of set) {
          if (other === member) continue;
          this.queue.push(() => {
            if (other.open) other.listener.message(copy);
          });
        }
      },
      close: () => {
        if (!member.open) return;
        member.open = false;
        set.delete(member);
        this.queue.push(() => listener.closed());
      },
    };
  };

  members(channel: string): number {
    return this.channels.get(channel)?.size ?? 0;
  }
}

export class LanNet {
  private hosts = new Map<string, (peer: LanPeer) => LanPeerHandle>();
  /** Open phone sockets, so a test can cut them. */
  sockets: { close: () => void }[] = [];
  /** Frames the phone sent, for assertions. */
  fromPhone: unknown[] = [];
  /** Frames the TV sent. */
  fromTv: unknown[] = [];

  constructor(private readonly queue: Queue) {}

  listen(endpoint: string, accept: (peer: LanPeer) => LanPeerHandle): void {
    this.hosts.set(endpoint, accept);
  }

  unlisten(endpoint: string): void {
    this.hosts.delete(endpoint);
  }

  connect = (host: string, port: number, listener: LanSocketListener): LanSocket => {
    const accept = this.hosts.get(`${host}:${port}`);
    let open = true;
    if (!accept) {
      // Nothing listening: the connect never succeeds and times out later.
      return { send: () => undefined, close: () => (open ? ((open = false), this.queue.push(() => listener.closed())) : undefined) };
    }
    let handle: LanPeerHandle | null = null;
    const shut = () => {
      if (!open) return;
      open = false;
      this.queue.push(() => listener.closed());
      this.queue.push(() => handle?.closed());
    };
    const peer: LanPeer = {
      send: (payload) => {
        if (!open) return;
        this.fromTv.push(payload);
        const copy = JSON.parse(JSON.stringify(payload)) as unknown;
        this.queue.push(() => open && listener.message(copy));
      },
      close: shut,
    };
    this.queue.push(() => {
      if (!open) return;
      handle = accept(peer);
      listener.connected();
    });
    const socket = {
      send: (payload: unknown) => {
        if (!open) return;
        this.fromPhone.push(payload);
        const copy = JSON.parse(JSON.stringify(payload)) as unknown;
        this.queue.push(() => open && handle?.receive(copy));
      },
      close: shut,
    };
    this.sockets.push(socket);
    return socket;
  };
}

/** Deterministic bytes, different on every call. */
export function counterBytes(seed = 1): (count: number) => Uint8Array {
  let byte = seed;
  return (count: number) => {
    const out = new Uint8Array(count);
    for (let i = 0; i < count; i += 1) {
      byte = (byte * 37 + 11) % 241;
      out[i] = byte;
    }
    return out;
  };
}
