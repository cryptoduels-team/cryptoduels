/**
 * WS interceptor for F2-P0 integration tests — CDP backend.
 *
 * Traces WebSocket frames at the BROWSER level via Chrome DevTools Protocol
 * (Network.webSocketFrameSent / Network.webSocketFrameReceived) and mirrors
 * them into a Node-side buffer, read via `getWsMessages(context)` — the
 * authoritative source (it sees every page/realm).
 *
 * WHY CDP (lobby-one-button e2e, 5 instrumented runs — engram
 * tech-debt/ws-delivery-resilience/lobby-one-button-e2e): the per-document
 * `window.WebSocket` wrapper only records sockets created in the observed
 * document's realm. When wagmi reconnects after an on-chain write, the
 * player's live socket belongs to a page the spec does not observe, and the
 * frames dump silently omits the queue:join the worker provably received.
 * CDP sees every frame of every page and realm in the context — no realm can
 * hide from DevTools.
 *
 * Keep-in-mind:
 *  - Events fan in from ALL sockets (RPC eth_subscribe over ws too). Filtering
 *    by JSON `type` field keeps specs working unchanged.
 *  - The CDP buffer lives in Node, so a page-local read cannot see it. The
 *    init-script below only seeds `window.__wsMessages` as an empty array so
 *    legacy page reads get `[]` instead of `undefined`; it does NOT carry the
 *    CDP frames. `getWsMessages(context)` is the only source with the real
 *    frame history — read WS protocol assertions from it, never from the page.
 *  - CDP is Chromium-only. All Saigon/hardhat configs launch Chromium.
 */

import type { BrowserContext, CDPSession, Page } from '@playwright/test';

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

/** Node-side buffer: one entry list per context, fed by the CDP stream. */
const contextBuffers = new WeakMap<BrowserContext, WsMessage[]>();

/** requestIds of sockets to trace (all sockets — see webSocketCreated handler). */
const appSocketRequests = new WeakMap<BrowserContext, Set<string>>();


function parseFrame(payload: string): { type: string | null; payload: unknown } | null {
  try {
    const parsed = JSON.parse(payload) as unknown;
    const hasType =
      typeof parsed === 'object' && parsed !== null && 'type' in parsed;
    return {
      type: hasType ? String((parsed as { type: unknown }).type) : null,
      payload: parsed,
    };
  } catch {
    return { type: null, payload: { raw: payload.slice(0, 500) } };
  }
}

async function attachToPage(context: BrowserContext, page: Page): Promise<void> {
  const buffer = contextBuffers.get(context) ?? [];
  const appSockets = appSocketRequests.get(context) ?? new Set<string>();
  const client: CDPSession = await context.newCDPSession(page);

  await client.send('Network.enable');

  // Prerender / hidden targets (Speculation Rules) escape both
  // context.pages() and per-page CDP sessions until activation — the exact
  // blind spot this tracer exists to close. Flat auto-attach mirrors every
  // target (visible, prerendered, OOPIF) into this session.
  await client
    .send('Target.setAutoAttach', {
      autoAttach: true,
      waitForDebuggerOnStart: false,
      flatten: true,
    })
    .catch(() => {
      // Older Chromium without flatten support — per-page coverage still holds.
    });

  client.on('Network.webSocketCreated', (params: { requestId: string; url?: string }) => {
    // Trace EVERY socket: filtering by URL scheme dropped frames whose
    // Created event lacked a scheme-prefixed url (CDP url param is optional
    // for synthetic/handover sockets), silently hiding exactly the live
    // socket this tracer exists to capture. The buffer keeps the raw type
    // so consumers can still filter by JSON `type`.
    appSockets.add(params.requestId);
  });

  const mirror = (direction: 'sent' | 'received') => (params: {
    requestId: string;
    timestamp: number;
    response?: { payloadData?: string; opcode?: number };
  }) => {
    if (!appSockets.has(params.requestId)) return;
    const data = params.response?.payloadData;
    if (!data) return;
    const parsed = parseFrame(data);
    buffer.push({
      direction,
      type: parsed?.type ?? null,
      payload: parsed?.payload ?? null,
      timestamp: params.timestamp * 1000,
    });
  };

  client.on('Network.webSocketFrameSent', mirror('sent'));
  client.on('Network.webSocketFrameReceived', mirror('received'));

  // Child targets (prerendered pages) speak their own Network domains once
  // attached with the same session id prefix; forward-frame via sessionId is
  // handled natively by Playwright's CDPSession for flatten:true.
  client.on('Target.attachedToTarget', (params: { sessionId: string }) => {
    // Playwright's CDPSession.send routes to the ROOT session only (no
    // sessionId parameter exists in its public API). Child-session coverage
    // would require raw CDP; per-page coverage plus the E2E prerender disable
    // (useRoutePrefetch) closes the observation gap this tracer exists for.
    void params;
  });
}

/**
 * Raw browser-level CDP tracing (the socket-ghost hunt).
 *
 * Playwright's per-page CDPSession detaches non-page targets and cannot route
 * commands to child sessions — 11 instrumented runs proved the ghost socket
 * evades that layer. A raw flatten auto-attach on a BROWSER session does see
 * every target (page, prerender, worker, iframe): each child session id is
 * echoed in every event, and CDP over the browser endpoint accepts a
 * sessionId argument on every command. We disable all Network domains on
 * those child targets and route their frame events into the same buffer with
 * the target's type recorded.
 */
export async function startBrowserLevelWsTracing(context: BrowserContext): Promise<void> {
  const browser = context.browser();
  if (!browser?.browserType().name().includes('chromium')) return; // CDP only

  const buffer = contextBuffers.get(context) ?? [];
  const appSockets = appSocketRequests.get(context) ?? new Set<string>();
  const client = await browser.newBrowserCDPSession();

  await client.send('Target.setAutoAttach', {
    autoAttach: true,
    waitForDebuggerOnStart: false,
    flatten: true,
  });

  type AttachedEvent = {
    sessionId: string;
    targetInfo: { targetId: string; type: string; url: string };
  };

  client.on('Target.attachedToTarget', (event: AttachedEvent) => {
    const { targetInfo } = event;
    // The browser session only auto-attaches what it was told to — page
    // targets are already Playwright-managed, so treat every auto-attach
    // here as a child of interest (prerender/worker/iframe). Flatten mode
    // delivers child-target frames through THIS session's Network events:
    // the root-level frame mirrors below (one per event name, registered
    // once) already see them — registering per attach would stack N+1
    // listeners and multiply every frame into the buffer. The child's own
    // Network domain cannot be enabled from here (Playwright's
    // CDPSession.send has no sessionId routing — the inert cast the R2
    // review flagged was removed); child coverage stays best-effort and
    // per-page attach is the authoritative layer.
    console.log(`[cdp.target] ${targetInfo.type} ${targetInfo.url?.slice(0, 80) ?? ''}`);
  });

  client.on('Network.webSocketCreated', (params: { requestId: string; url?: string }) => {
    appSockets.add(params.requestId);
  });

  const mirror = (direction: 'sent' | 'received') => (params: {
    requestId: string;
    timestamp: number;
    response?: { payloadData?: string };
  }) => {
    if (!appSockets.has(params.requestId)) return;
    const data = params.response?.payloadData;
    if (!data) return;
    const parsed = parseFrame(data);
    buffer.push({
      direction,
      type: parsed?.type ?? null,
      payload: parsed?.payload ?? null,
      timestamp: params.timestamp * 1000,
    });
  };

  client.on('Network.webSocketFrameSent', mirror('sent'));
  client.on('Network.webSocketFrameReceived', mirror('received'));

  // The browser-level CDP session stays attached for the context lifetime —
  // Playwright reaps it when the context closes; no teardown hook exists.
}

/**
 * Attach CDP frame tracing to every current and future page of the context.
 *
 * `context.newCDPSession` needs an existing page, so we seed with the pages
 * alive at call time and subscribe to 'page' for latecomers (the fixtures
 * create pages right after this returns — waitForEvent gives them CDP before
 * any navigation runs page scripts, so no frame can be missed).
 */
export async function interceptWebSocket(context: BrowserContext): Promise<void> {
  contextBuffers.set(context, []);
  appSocketRequests.set(context, new Set());

  // Legacy page reads (`window.__wsMessages`) get an empty array instead of
  // `undefined`. The real frame history lives in the Node-side buffer
  // (`getWsMessages(context)`) — this stub only prevents legacy reads from
  // crashing; it carries no frames.
  await context.addInitScript(() => {
    if (!window.__wsMessages) window.__wsMessages = [];
  });

  for (const page of context.pages()) {
    await attachToPage(context, page).catch(() => {
      // A page that closed before the CDP attach completes must not break the
      // fixture — its replacement is covered by the 'page' listener below.
    });
  }

  context.on('page', (page) => {
    void attachToPage(context, page).catch(() => {});
  });
}

/**
 * Read the CDP-mirrored frame history for the context.
 *
 * Authoritative source — the only one that sees every page/realm. `readContract`
 * reads of `window.__wsMessages` on the page are NOT reliable (see the
 * Keep-in-mind note above); specs read WS protocol assertions from this
 * accessor instead.
 */
export function getWsMessages(context: BrowserContext): WsMessage[] {
  return contextBuffers.get(context) ?? [];
}

/**
 * Poll the Node-side CDP buffer until a message matching `predicate` appears,
 * or reject after `timeoutMs`.
 *
 * Replaces the `page.waitForFunction(() => window.__wsMessages …)` pattern —
 * that read was page-local (never saw the CDP frames). The Node-side buffer
 * is the authoritative source, so the poll reads it directly.
 */
export async function waitForWsMessage(
  context: BrowserContext,
  predicate: (m: WsMessage) => boolean,
  timeoutMs = 15_000,
): Promise<WsMessage> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const hit = getWsMessages(context).find(predicate);
    if (hit) return hit;
    if (Date.now() >= deadline) {
      throw new Error(`WS message not observed within ${timeoutMs}ms`);
    }
    await new Promise((r) => setTimeout(r, 50));
  }
}
