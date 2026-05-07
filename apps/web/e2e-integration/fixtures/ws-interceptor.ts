/**
 * WS interceptor for F2-P0 integration tests.
 *
 * Hooks the native `WebSocket` constructor to capture every sent/received
 * frame with a high-resolution timestamp. Stored on `window.__wsMessages`
 * for assertions post-test.
 *
 * MUST be called via `context.addInitScript` BEFORE `page.goto` — otherwise
 * Serwist or React's WS client establishes the connection before the hook
 * lands and the initial messages are missed.
 *
 * @security A regression where the worker emits `duel:resolved` before
 *   `match:found` (out-of-order) is hidden by example tests but caught
 *   here. The protocol order is the contract.
 */

import type { BrowserContext } from '@playwright/test';

export type WsMessage = {
  direction: 'sent' | 'received';
  type: string | null;
  payload: unknown;
  timestamp: number;
};

declare global {
  interface Window {
    __wsMessages?: WsMessage[];
  }
}

export async function interceptWebSocket(context: BrowserContext): Promise<void> {
  await context.addInitScript(() => {
    const messages: WsMessage[] = [];
    Object.defineProperty(window, '__wsMessages', { value: messages, writable: false });

    const NativeWebSocket = window.WebSocket;
    const Wrapped = function (this: WebSocket, url: string | URL, protocols?: string | string[]) {
      const ws = new NativeWebSocket(url, protocols);
      const originalSend = ws.send.bind(ws);
      ws.send = (data: string | ArrayBufferLike | Blob | ArrayBufferView) => {
        try {
          const parsed = typeof data === 'string' ? JSON.parse(data) : { raw: '<binary>' };
          messages.push({
            direction: 'sent',
            type: typeof parsed === 'object' && parsed && 'type' in parsed ? parsed.type : null,
            payload: parsed,
            timestamp: performance.now(),
          });
        } catch {
          messages.push({
            direction: 'sent',
            type: null,
            payload: { raw: '<unparseable>' },
            timestamp: performance.now(),
          });
        }
        return originalSend(data as never);
      };
      ws.addEventListener('message', (event: MessageEvent) => {
        try {
          const parsed = typeof event.data === 'string' ? JSON.parse(event.data) : event.data;
          messages.push({
            direction: 'received',
            type: typeof parsed === 'object' && parsed && 'type' in parsed ? parsed.type : null,
            payload: parsed,
            timestamp: performance.now(),
          });
        } catch {
          messages.push({
            direction: 'received',
            type: null,
            payload: { raw: '<unparseable>' },
            timestamp: performance.now(),
          });
        }
      });
      return ws;
    } as unknown as typeof WebSocket;
    Wrapped.prototype = NativeWebSocket.prototype;
    // CONNECTING/OPEN/CLOSING/CLOSED are static readonly on the lib class —
    // the wrapped constructor still resolves them via prototype chain through
    // NativeWebSocket, no copy needed.
    window.WebSocket = Wrapped;
  });
}

/**
 * Asserts that the WS protocol followed the expected duel sequence:
 *   sent: queue:join → received: match:found → received: duel:resolved
 *
 * Each message must appear EXACTLY ONCE (exactly-once delivery contract).
 * Out-of-order or duplicates fail.
 */
export function assertDuelWsProtocol(messages: readonly WsMessage[]): void {
  const expected = [
    { direction: 'sent', type: 'queue:join' },
    { direction: 'received', type: 'match:found' },
    { direction: 'received', type: 'duel:resolved' },
  ] as const;

  for (const exp of expected) {
    const matches = messages.filter((m) => m.direction === exp.direction && m.type === exp.type);
    if (matches.length === 0) {
      const seen = messages.map((m) => `${m.direction}:${m.type ?? '?'}`).join(' → ');
      throw new Error(`Expected ${exp.direction} ${exp.type} not seen. Sequence: ${seen}`);
    }
    if (matches.length > 1) {
      throw new Error(
        `Expected exactly-once for ${exp.direction} ${exp.type}, got ${matches.length}`,
      );
    }
  }

  // Order check
  const indices = expected.map(
    (exp) => messages.findIndex((m) => m.direction === exp.direction && m.type === exp.type),
  );
  for (let i = 1; i < indices.length; i++) {
    if (indices[i] < indices[i - 1]) {
      throw new Error(
        `WS protocol out of order: ${expected[i].type} appeared before ${expected[i - 1].type}`,
      );
    }
  }
}
