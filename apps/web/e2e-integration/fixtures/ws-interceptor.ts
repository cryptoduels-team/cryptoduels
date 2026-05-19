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
    // CONNECTING/OPEN/CLOSING/CLOSED are STATIC fields on the WebSocket class —
    // NOT on the prototype. The wrapped constructor MUST copy them or any
    // consumer code doing `WebSocket.OPEN` against the global will read
    // `undefined`. Combined with `wsRef.current?.readyState === undefined` when
    // the ref is unset, the comparison `undefined === undefined` evaluates to
    // `true`, causing `useWebSocket.connect()` to early-return on its
    // "already open" guard and NEVER actually open a WS in the integration
    // browser. Engram tech-debt/integration-ws-not-connected-on-matchmaking
    // (#1696) — this is the root cause of spec 03's "Conectando al servidor…"
    // timeout, not the connectorClient identity hypothesis that earlier
    // diagnose suggested.
    (Wrapped as unknown as { CONNECTING: number }).CONNECTING = NativeWebSocket.CONNECTING;
    (Wrapped as unknown as { OPEN: number }).OPEN = NativeWebSocket.OPEN;
    (Wrapped as unknown as { CLOSING: number }).CLOSING = NativeWebSocket.CLOSING;
    (Wrapped as unknown as { CLOSED: number }).CLOSED = NativeWebSocket.CLOSED;
    window.WebSocket = Wrapped;
  });
}

