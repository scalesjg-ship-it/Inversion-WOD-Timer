import { describe, expect, it } from 'vitest';

import { createLogoPageLink, type PageSocket } from './pageLink';

class FakeSocket implements PageSocket {
  static last: FakeSocket | null = null;
  readyState = 0;
  sent: string[] = [];
  onopen: ((event: unknown) => void) | null = null;
  onmessage: ((event: { data: unknown }) => void) | null = null;
  onerror: ((event: unknown) => void) | null = null;
  onclose: ((event: unknown) => void) | null = null;
  constructor(public url: string) {
    FakeSocket.last = this;
  }
  send(data: string) {
    this.sent.push(data);
  }
  close() {
    this.readyState = 3;
    this.onclose?.({});
  }
  open() {
    this.readyState = 1;
    this.onopen?.({});
  }
  replyJoin() {
    const join = JSON.parse(this.sent.find((frame) => frame.includes('phx_join')) ?? '{}') as { ref?: string };
    this.onmessage?.({
      data: JSON.stringify({ event: 'phx_reply', ref: join.ref, payload: { status: 'ok' } }),
    });
  }
}

describe('logo page realtime link', () => {
  it('heartbeats, rejoins after a drop, and waits for a live channel before send', async () => {
    const payloads: unknown[] = [];
    const link = createLogoPageLink({
      url: 'wss://example.supabase.co/realtime/v1/websocket',
      topic: 'realtime:americana-logo-' + 'ab'.repeat(16),
      anonKey: 'anon-key-value-1234567890',
      hello: { kind: 'logo-hello', token: 'ab'.repeat(16) },
      openSocket: (url) => new FakeSocket(url),
      onPayload: (payload) => payloads.push(payload),
      heartbeatMs: 20,
      reconnectMs: 5,
    });

    const first = FakeSocket.last;
    first?.open();
    first?.replyJoin();
    expect(link.joined()).toBe(true);
    expect(first?.sent.some((frame) => frame.includes('logo-hello'))).toBe(true);

    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(first?.sent.some((frame) => frame.includes('heartbeat'))).toBe(true);

    first?.close();
    expect(link.joined()).toBe(false);
    await new Promise((resolve) => setTimeout(resolve, 15));
    const second = FakeSocket.last;
    expect(second).not.toBe(first);
    const waiting = link.ensureJoined(80);
    second?.open();
    second?.replyJoin();
    await waiting;
    expect(link.joined()).toBe(true);
    link.send({ kind: 'logo-done', token: 'ab'.repeat(16) });
    expect(second?.sent.some((frame) => frame.includes('logo-done'))).toBe(true);

    second?.onmessage?.({
      data: JSON.stringify({
        event: 'broadcast',
        payload: { payload: { kind: 'logo-ack', ok: true, message: 'saved' } },
      }),
    });
    expect(payloads).toEqual([{ kind: 'logo-ack', ok: true, message: 'saved' }]);
    link.close();
  });
});
