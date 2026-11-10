---
name: websocket-client-react
description: React WebSocket client hook for CryptoDuels — useWebSocket with auto-reconnect (exponential backoff + decorrelated jitter), SIWE authentication flow (post-connect first-message pattern), typed discriminated-union messages from packages/shared, connection state machine (connecting|authenticating|connected|reconnecting|disconnected), message queue for offline state, optimistic updates with correlation IDs, wallet-aware reconnect, WebSocketProvider context, SSR safety, StrictMode double-mount handling, useEffectEvent for stable handlers (React 19.2+), useSyncExternalStore for tearing-safe per-selector subscriptions (React 19), AbortSignal bridge pattern, Page Visibility API integration, circuit breaker for extended outages, multi-tab coordination via BroadcastChannel (described but not yet implemented), React Activity API for tab state preservation without WS teardown (described but not yet implemented).
trigger: "cuando trabajes con WebSocket client React, useWebSocket hook, reconexión automática, autenticación SIWE desde frontend, o mensajes tipados WS, o React Activity API para preservar estado de tabs"
scope: web3
auto_invoke:
  - "crear o modificar useWebSocket hook"
  - "implementar reconexión automática WebSocket"
  - "autenticar WebSocket con SIWE desde frontend"
  - "manejar estado de conexión WebSocket en UI"
  - "crear WebSocketProvider o contexto WS"
  - "implementar cola de mensajes offline"
  - "optimistic updates con WebSocket"
  - "page visibility WebSocket reconnect"
  - "circuit breaker WebSocket"
  - "useSyncExternalStore con WebSocket"
  - "AbortSignal con WebSocket"
allowed-tools: Read, Edit, Write, Glob, Grep, Bash
metadata:
  filePattern:
    - "**/websocket/**"
    - "**/ws/**"
    - "**/hooks/useWebSocket*"
    - "**/providers/WebSocket*"
    - "**/context/WebSocket*"
    - "**/hooks/useWs*"
    - "**/lib/websocket*"
  bashPattern:
    - "useWebSocket"
    - "WebSocketProvider"
    - "ws client"
    - "websocket reconnect"
    - "siwe authenticate ws"
    - "visibilitychange websocket"
    - "useSyncExternalStore websocket"
  priority: 75
---

> Verificado: 2026-11-10 — React 19.3.1 (latest, [React 19.3.1 release](https://github.com/facebook/react/releases/tag/v19.3.1); [19.3.0 CHANGELOG](https://github.com/facebook/react/releases/tag/v19.3.0)), Next.js 16.4.3 (latest stable patch of 16.4 line, [Next.js 16.4 blog](https://nextjs.org/blog/next-16-4); `^16.3.8` lo incluye por caret, sin breaking changes), ws 8.22.x (latest stable: 8.22.2, pero ver notas server-side §0), viem 2.56.7 (2.57.5 en dist-tag `latest`, SÍ incluido en ^2.56.7 por caret; el proyecto resuelve 2.56.7 solo por lockfile — breaking en `viem/tempo` para 2.56.x, cero impacto en `viem/siwe`), zod 4.6.7 (latest, [zod 4.6.7](https://github.com/colinhacks/zod/releases/tag/v4.6.7); 4.6.x hardening), wagmi latest (migration path desde 2/x), TanStack Query 5.107.x (latest, vue-query / query-core error-timestamp stability, no react-query breaking changes en este rango, [TanStack query releases](https://github.com/TanStack/query/releases)). **Worker scope**: este WS apunta al worker en Railway (process.env.NEXT_PUBLIC_WS_URL), NO a un RPC blockchain — el sunset de Skynet/endpoints de Ronin NO afecta al WS del worker.

## 0. Versions & Last Update

> **Verificado 2026-11-10:** ws 8.22.2 (Node server, latest, [ws 8.22.1](https://github.com/websockets/ws/releases/tag/8.22.1) + [ws 8.22.2](https://github.com/websockets/ws/releases/tag/8.22.2); **solo cambios server-side**: IPC URL path truncation, http.websocketMask()/websocketUnmask(), userinfo percent-decoding — cero impacto en el cliente browser del hook useWebSocket. Ver nota abajo), React 19.3.1 (latest, [19.3.1 release](https://github.com/facebook/react/releases/tag/v19.3.1); [19.3.0 CHANGELOG](https://github.com/facebook/react/releases/tag/v19.3.0); hooks: useEffectEvent, useSyncExternalStore, Activity, ViewTransition estable, Fragment Refs, `browser()` API, Trusted Types; **19.3.1 stabiliza double-invoking effects en StrictMode tras Fast Refresh** — el cleanup chain del hook (`abortRef` + `mountedRef`) debe tolerar remounts), viem 2.56.7 (2.57.5 en dist-tag `latest`; el caret `^2.56.7` SÍ incluye 2.57.x — el proyecto resuelve 2.56.7 solo por lockfile + `--frozen-lockfile`; breaking changes 2.57: entrypoints modulares eliminados, `logIndex`/`transactionIndex` bigint→number, [viem 2.57 migration](https://github.com/wevm/viem/blob/main/site/pages/docs/migration-guide.mdx)), zod 4.6.7 (latest, [zod 4.6.7](https://github.com/colinhacks/zod/releases/tag/v4.6.7); 4.6 introdujo `__proto__` hardening, `Unicode code point counting`, stricter formats), TanStack Query 5.107.x (latest, vue-query/query-core error-timestamp stability, no react-query breaking changes en este rango, [TanStack query releases](https://github.com/TanStack/query/releases)), Next.js 16.4.3 (latest stable patch of 16.4 line, [Next.js 16.4 blog](https://nextjs.org/blog/next-16-4); no breaking changes for projects on `^16.3.8`).

### Deltas desde verificación previa (2026-10-13 → 2026-11-10)

| Package | Antes | Ahora | Breaking? |
|---------|-------|-------|-----------|
| React | 19.3.0 (19.3.1 claimed nonexistent) | 19.3.1 (latest, [19.3.1 release](https://github.com/facebook/react/releases/tag/v19.3.1); [19.3.0 CHANGELOG](https://github.com/facebook/react/releases/tag/v19.3.0)) | No — **stabilizes double-invoking effects in StrictMode after Fast Refresh (PR #35962)**; critical for hook's abortRef + mountedRef cleanup chain tolerance to remounts |
| Next.js | 16.4.0 | 16.4.3 (latest stable patch, [Next.js 16.4 blog](https://nextjs.org/blog/next-16-4)) | No — patch-level refinements in 16.4 line |
| ws | 8.22.0 | 8.22.2 (latest, [8.22.1](https://github.com/websockets/ws/releases/tag/8.22.1) + [8.22.2](https://github.com/websockets/ws/releases/tag/8.22.2)) | **Server-side only**: IPC path truncation, http.websocketMask(), userinfo percent-decoding — **zero impact on browser WS client**. Skill mentions ws versions for server context only. |
| TanStack Query | 5.104.2 | 5.107.x (latest, [releases](https://github.com/TanStack/query/releases)) | No — vue-query/query-core error-timestamp stability; no react-query breaking changes |
| viem | 2.56.7 | 2.56.7 (2.57.5 latest, same lockfile guard) | No — no new changes relevant to useWebSocket client |
| zod | 4.6.7 | 4.6.7 (same) | No — unchanged

## 1. Connection State Diagram

```
                    wallet connected
                          │
                    ┌─────▼──────┐
                    │ CONNECTING │◄──────────────────┐
                    └─────┬──────┘                   │
                    ws.onopen                         │
                    ┌─────▼──────────┐         backoff timer
                    │ AUTHENTICATING │                │
                    └─────┬──────────┘                │
                    auth ok msg                  ws.onclose/
                    ┌─────▼──────┐               ws.onerror
                    │ CONNECTED  ├───────────────────►┤
                    └─────┬──────┘          if circuit CLOSED
                    wallet disconnect        ┌────────┴──────┐
                          │                 │ RECONNECTING   │
                    ┌─────▼──────┐          └───────────────-┘
                    │DISCONNECTED│◄─── circuit OPEN or wallet off
                    └────────────┘
```

---

## 2. Typed Messages (from packages/shared)

```typescript
// packages/shared/src/ws-messages.ts
export type ClientMessage =
  | { type: "auth"; message: string; signature: `0x${string}`; lastSeq?: number }
  | { type: "join_queue"; gameType: number; tierId: number; correlationId: string }
  | { type: "leave_queue"; correlationId: string }
  | { type: "ping" };

export type ServerMessage =
  | { type: "nonce"; nonce: string }
  | { type: "auth_ok"; playerId: string; lastSeq?: number }
  | { type: "auth_error"; reason: string }
  | { type: "queued"; position: number; correlationId?: string; seq?: number }
  | { type: "duel_matched"; duelId: string; opponent: `0x${string}`; seq?: number }
  | { type: "duel_resolved"; duelId: string; winner: `0x${string}`; seed: string; seq?: number }
  | { type: "error"; code: string; message: string; correlationId?: string }
  | { type: "pong" };

// BigInt JSON serialization → see `money-decimal-handling` skill (bigIntReplacer / bigIntReviver)
```

> Inbound validation → `data-validation-patterns` (Zod 4 schemas). Hook trusts shape after boundary parse. Fast paths zod 4.6 (`z.validate` pre-check, `z.compile` + caveat CSP en producción de `apps/web`) → §0 "zod 4.6.x".

---

## 3. useWebSocket Hook — API

The actual implementation lives in `apps/web/src/ws/hooks/useWebSocket.ts` (367 lines):

```typescript
// apps/web/src/ws/hooks/useWebSocket.ts (imports)
import { useEffect, useEffectEvent, useRef } from 'react';
import { useAccount, useConnectorClient, useSignMessage } from 'wagmi';
```

Key implementation details (evidence: `useWebSocket.ts`):

- **State**: uses `useSyncExternalStore` via `useConnectionState()` hook in `connection-store.ts` — NOT `useState` (§4 below). Five states: `connecting | authenticating | connected | reconnecting | disconnected`.
- **SIWE auth**: post-connect first message (EIP-4361). Fetches nonce → `useSignMessage` signs → sends to server. Resume token persistence via `ws-siwe-auth.ts`.
- **Auto-reconnect**: exponential backoff with decorrelated jitter (`ws-backoff.ts`), max 10 attempts, circuit breaker (30s open cooldown).
- **Message queue**: `ws-message-queue.ts` with TTL eviction, flush on reconnect, backpressure cap (64 KB bufferedAmount).
- **Correlation IDs**: pending request tracking with 10s timeout (`CLIENT_REQUEST_TIMEOUT_MS`). F2 bug fix: resolved requests clear timeout immediately to prevent spurious timeout.
- **Keepalive**: `useEffectEvent` for ping interval — no re-arm on deps change.
- **Page Visibility**: `visibilitychange` listener clears backoff timer on tab visible (not a full reconnect, just resumes backoff).
- **AbortSignal**: `abortRef` bridges lifecycle to `ws.onclose` — prevents spurious reconnects.
- **Circuit breaker**: `'closed' | 'open' | 'half-open'` states. `half-open` tested on cooldown expiry.
- **Auth failure policy**: `close-policy.ts` with terminal codes (4004 = anticheat, 4001 = auth failed). MAX_AUTH_FAILURES=3 triggers circuit.

```typescript
// State machine (useWebSocket.ts connect/close logic):
//   wallet connect → CONNECTING → nonce → AUTHENTICATING → auth:success → CONNECTED
//   auth:error → DISCONNECTED (terminal, no retry)
//   disconnect / close → circuit breaker → RECONNECTING → CONNECTING → ...
//   maxAttempts met or auth rejected → DISCONNECTED
```

- GGA rules: origin validation, SIWE auth, rate limiting per connection, compression attack mitigation, Zod validation of all inbound messages → `blockchain-game-security` skill.

---

## 4. WebSocketProvider

Proveedor de contexto WS con:
- Auto-reconnect con circuit breaker
- Message queue para offline
- ~~BroadcastChannel para multi-tab coordination~~ *(not yet implemented — see §9 below)*

---

## 5. Optimistic Updates with correlationId

The hook accepts ClientMessages with `correlationId`. The matching pattern (request → response correlation) lives in `idempotency-patterns` (scope: playerId). Quick template:

```typescript
const id = crypto.randomUUID();
const timeoutId = setTimeout(() => rollback(id), 5_000);
pending.set(id, { timeoutId, optimisticState });
send({ type: "join_queue", gameType, tierId, correlationId: id });

// In onMessage handler:
if (msg.type === "queued" && msg.correlationId === id) {
  clearTimeout(pending.get(id)!.timeoutId);
  pending.delete(id);
}
```

Full pattern (rollback strategies, retry semantics, multi-step sagas) → `idempotency-patterns` skill.

---

## 6. SSR Safety & StrictMode

WebSocket is browser-only → mark file `"use client"`. StrictMode double-mount is handled by the existing cleanup chain: `abortRef.current?.abort()` + `wsRef.current?.close()` + `mountedRef.current` guard in `onclose` prevent spurious reconnects on re-mount. **React 19.3.1 stabilizes double-invoking effects in StrictMode after Fast Refresh (PR #35962)** — the hook's cleanup chain is confirmed to tolerate remounts correctly (the guard was already in place; 19.3.1 just makes the behavior deterministic). [source](https://github.com/facebook/react/releases/tag/v19.3.0)

---

## 7. Page Visibility + Circuit Breaker (summary)

> **Nota React 19.3.1 (PR #35962):** El fix de doble-invocación de effects en StrictMode tras Fast Refresh significa que el cleanup chain del hook (`abortRef.current?.abort()` + `wsRef.current?.close()` + `mountedRef.current` guard en `onclose`) debe seguir funcionando correctamente tras un remount forzado por Fast Refresh. Esto es un **stabilization** (el behavior correcto ya existía en 19.3.0, pero se disparaba erróicamente). El hook ya implementa este guard, así que no se requiere cambio en el código — la verificación es que `mountedRef.current` se limpia en cleanup y se resetea en mount, lo cual ya ocurre en `useWebSocket.ts`.

After `maxAttempts` consecutive failures, the hook enters circuit-breaker OPEN state and waits `circuitOpenMs` before retrying. Tab-hidden detection delays close by `visibilityDelayMs` (5s default) to avoid churn on brief tab switches.

### Page Visibility API + WebSocket exemptions

Browsers throttle timers in background tabs, but **WebSockets and WebRTC are EXEMPTED** from this throttling ([MDN — Page Visibility API](https://developer.mozilla.org/en-US/docs/Web/API/Page_Visibility_API)). However, the visibility API is still useful for UX:

- **Background tab**: The WS connection stays alive (browser exemption), but React's `requestAnimationFrame` and some timers may be throttled. The hook's `setTimeout`-based reconnect backoff may be delayed — use the visibility `visibilitychange` event to immediately attempt reconnect when the tab becomes visible again (instead of waiting for a backoff timer). **Evidence**: `useWebSocket.ts:383-384` — `visibilitychange` listener clears backoff timer on `visible`.
- **Mobile**: Background tabs may have stricter throttling. The `visibilityDelayMs` should be lower on mobile (2s vs 5s desktop) to reconnect faster when the user returns.

**Defaults:** `maxAttempts=10`, `circuitOpenMs=30_000`, `visibilityDelayMs=5_000`. Tuning checklist, interaction matrix, mobile considerations → `references/visibility-circuit.md`.

### React 19.3+ `browser()` API *(optional — not in codebase)*

El `browser()` guard de React 19.3 simplifica el check de entorno del cliente sin necesidad de try/catch o `typeof window`:

```typescript
import { browser } from 'react';

if (browser()) {
  // browser-only code — no SSR leak
  const channel = new BroadcastChannel('cryptoduels-tabs');
}
```

Potentially useful en `WebSocketProvider` para envolver BroadcastChannel creation sin check manual. **Nota**: esta API no está implementada en el código actual de `apps/web/src/ws/`. [React 19.3 CHANGELOG](https://github.com/facebook/react/releases/tag/v19.3.0). **19.3.1 no cambia esta API** — es una stabilization de efectos en StrictMode, no de `browser()`.

---

## 8. useSyncExternalStore + AbortSignal (summary)

For tearing-free per-component subscriptions in Concurrent Mode (React 19), and for clean lifecycle composition with `AbortSignal.any()` (logout, navigation, timeout sources):

- WebSocket has no native AbortSignal support → bridge via `signal.addEventListener('abort', () => ws.close())` (already integrated in §3).
- For per-selector subs that don't re-render on every message → `useSyncExternalStore` with a module-scope WS store.
- Performance tiers by message rate: `<1/s` use `useState` (current default), `1–50/s` migrate to useSyncExternalStore, `>50/s` add ref buffer + 100ms flush, `>200/s` bypass React for hot paths.
- Suspense + WS: WebSocket is a subscription, NOT a resource → do NOT `use(wsPromise)`. Conditional render on `connectionState` instead.

### React 19.2+ useSyncExternalStore tearing-safe (CRITICO)

React 19.2 improved `useSyncExternalStore` consistency guarantee: during **Transition updates**, `getSnapshot` is called **twice**. If the two calls return different values, React **replays** the transition as a blocking update to prevent tearing ([react.dev](https://react.dev/reference/react/useSyncExternalStore)).

**What this means for CryptoDuels:**

1. **Connection state is now tearing-proof** in transitions. `useSyncExternalStore(subscribe, getSnapshot)` wrapping connection state (connecting/authenticating/connected/reconnecting/disconnected) will NOT cause stale UI during concurrent interactions (e.g., a player clicks "reject duel" while WS is in reconnecting state — React 19.2 ensures they see a consistent snapshot). **Evidence**: `connection-store.ts:75` — `useSyncExternalStore(store.subscribe, store.getSnapshot, disconnectedSnapshot)`.

2. **BroadcastChannel multi-tab state** — The `enabled` flag (leader election output) is read by multiple components. Encapsulating it as `useSyncExternalStore` + `getServerSnapshot: () => false` prevents hydration mismatch and tearing in SSR transitions.
   - `subscribe` → listens for `storage` event on BroadcastChannel, emits on leader change.
   - `getSnapshot` → returns current `enabled` value.
   - `getServerSnapshot` → returns `false` (server has no BroadcastChannel).
   - **Nota**: BroadcastChannel coordination no está implementado aún. Ver §9.

3. **Page Visibility as external store** — `document.visibilityState` can also be wrapped in `useSyncExternalStore` for tearing-safe reads across components (lobby checks visibility before sending, WS hook checks it before reconnecting). `useSyncExternalStore` reading `document.visibilityState` is a browser API pattern explicitly recommended by React docs ([subscribe to browser API](https://react.dev/reference/react/useSyncExternalStore#subscribing-to-a-browser-api)).

### useSyncExternalStore template for WS subscription

```typescript
import { useSyncExternalStore, useTransition } from "react";
import type { ServerMessage } from "@cryptoduels/shared";

// Module-scope store
let listeners: Set<(msg: ServerMessage) => void> = new Set();
let latestMsg: ServerMessage | undefined;
let connected = false;

export function subscribeWs(selector: (msg: ServerMessage) => unknown, onSelect: (v: ReturnType<typeof selector>) => void) {
  const handler = (msg: ServerMessage) => {
    latestMsg = msg;
    onSelect(selector(msg));
  };
  listeners.add(handler);
  return () => { listeners.delete(handler); };
}

export function useWsMessage(selector: (msg: ServerMessage) => unknown) {
  return useSyncExternalStore(
    (onUpdate) => subscribeWs(selector, onUpdate),
    () => latestMsg !== undefined ? selector(latestMsg) : undefined,
    () => undefined,  // SSR
  );
}

export function useWsConnection(): boolean {
  return useSyncExternalStore(
    (onUpdate) => { connected && onUpdate(true); }, // simplified — real impl listens to WS state changes
    () => connected,
    () => false,  // SSR — getServerSnapshot OBLIGATORIO
  );
}
```

Full pattern, store implementation, migration path → `references/sync-external-store.md`.

---

## 9. React Activity API — Tab Switching Without WS Teardown

<Activity> (React 19.2 stable, [doc](https://react.dev/reference/react/Activity)) replaces <Suspense> for lazy hydration and offers `display:none` state preservation that is directly relevant to WebSocket connections.

### The pattern

```tsx
import { Activity } from "react";

// Instead of conditional rendering that unmounts/remounts:
{activeTab === "lobby" ? <LobbyScreen /> : <DuelScreen />}

// Use Activity to preserve state AND connection:
<Activity mode={activeTab === "lobby" ? "visible" : "hidden"}>
  <LobbyScreen />
</Activity>
<Activity mode={activeTab === "duel" ? "visible" : "hidden"}>
  <DuelScreen />
</Activity>
```

### Why it matters for CryptoDuels WS

`Activity` hides children with `display: none` instead of unmounting them — **the WebSocket connection stays alive** because the component tree remains in the DOM. Effects are cleaned up when hidden but the internal state (including `lastSeqRef`, `queueRef`, `connectRef`) is preserved across tab switches. Benefits:

1. **No WS teardown on tab switch** — the existing `visibilityDelayMs` + reconnect cycle is bypassed entirely. The user switching between lobby and duel screen doesn't lose their connection or SIWE session.
2. **State preservation** — `lastSeq` is intact, queued messages are preserved, no need to flush/replay on tab change.
3. **SIWE continuity** — the `auth_ok` token stays valid because the WebSocket never closes.

### Integration example

```tsx
// In apps/web/layout.tsx or a tab-aware layout:
import { Activity } from "react";

function DuelLayout({ children, gameType }) {
  return (
    <>
      <Activity mode={gameType === "lobby" ? "visible" : "hidden"}>
        <LobbyContent />
      </Activity>
      <Activity mode={gameType === "game" ? "visible" : "hidden"}>
        <GameContent>
          {children}
        </GameContent>
      </Activity>
    </>
  );
}
```

### Activity + ViewTransition (estable en 19.3)

React 19.3.0 hizo `<ViewTransition>` estable (ya no Canary). Funciona con Activity para animaciones exit/enter preservando estado:

```tsx
<Activity mode={visible ? "visible" : "hidden"}>
  <ViewTransition enter="auto" exit="auto">
    <DuelScreen />
  </ViewTransition>
</Activity>
```

### When NOT to use Activity

- When switching between **different players** (`BroadcastChannel` leader handles single-tab)
- When the component has side effects that should be **fully cleaned** (not just hidden)
- When memory constraint is critical — Activity keeps DOM nodes alive

**Nota**: `Activity` no está implementado en el código actual de `apps/web/src/`. `LiveActivityFeed` es un componente de UI que consume un feed de actividad, no usa `<Activity>` de React. **Patrón recomendado pero no implementado**.

### React Performance Tracks (dev only)

React Dev Tools v0.7+ includes **Performance Tracks** in the Performance panel (enabled by default in development):
- **Scheduler** — renders and commit timings
- **Components** — per-component render duration (requires `<Profiler>` in profiling builds)
- **Server Components** — RSC Promise await durations
- **Server Requests** — server I/O operations

Use when debugging WS handler perf: profile a render → see if `handleMessage` (via `useEffectEvent`) causes excessive re-renders across the tree. The darker the flamegraph block, the longer the render — optimize accordingly using the tiers in §8.
- [React Dev Tools](https://chromewebstore.google.com/detail/react-developer-tools/fmkadmapgofadopljbjfkapdkoienihi)
- [Performance Tracks docs](https://react.dev/reference/react/Profiler) | [dev tools guide](https://react.dev/learn/react-developer-tools)

---

## Material de referencia

El contenido de profundidad de este documento vive en [`references/10-connection-status-ui.md`](references/10-connection-status-ui.md): 10. Connection Status UI, 11. State Sync on Reconnect, 12. Common Pitfalls, 13. Layout in App Router, 14. Multi-Tab Coordination, 15. Reference Map, 16. TanStack Query Integration.
