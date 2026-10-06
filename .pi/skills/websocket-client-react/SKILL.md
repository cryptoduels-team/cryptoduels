---
name: websocket-client-react
description: React WebSocket client hook for CryptoDuels — useWebSocket with auto-reconnect (exponential backoff + decorrelated jitter), SIWE authentication flow (post-connect first-message pattern), typed discriminated-union messages from packages/shared, connection state machine (connecting|authenticating|connected|reconnecting|disconnected), message queue for offline state, optimistic updates with correlation IDs, wallet-aware reconnect, WebSocketProvider context, SSR safety, StrictMode double-mount handling, useEffectEvent for stable handlers (React 19.2+), useSyncExternalStore for tearing-safe per-selector subscriptions (React 19), AbortSignal bridge pattern, Page Visibility API integration, circuit breaker for extended outages, multi-tab coordination via BroadcastChannel, React Activity API for tab state preservation without WS teardown.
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

> Verificado: 2026-10-06 — React 19.3.0 (useEffectEvent estable, Activity API, useSyncExternalStore tearing-safe en transitions, Performance Tracks, ViewTransition estable, Fragment Refs, `browser()` API, Trusted Types, fix useEffectEvent+forwardRef), ws 8.21.3 (permessage-deflate validation, fragment counter fix; 8.22.0 latest — `protocols` option, fix close args), viem 2.56.7 (2.57.3 en dist-tag `latest`, SÍ incluido en ^2.56.7 por caret; el proyecto resuelve 2.56.7 solo por lockfile — breaking en `viem/tempo` para 2.56.x, zero impacto en `viem/siwe`), zod 4.6.x (`z.compile`/`z.validate` para validación WS — con caveat CSP en producción), wagmi latest (migration path desde 2.x), TanStack Query 5.103.1 (5.104.1 latest, chore only). **Worker scope**: este WS apunta al worker en Railway (process.env.NEXT_PUBLIC_WS_URL), NO a un RPC blockchain — el sunset de Skynet/endpoints de Ronin NO afecta al WS del worker.

## 0. Versions & Last Update

> **Verificado 2026-10-06:** ws 8.21.3 (Node server, `protocols` option y close args fix en 8.22.0 dentro de `^8.21.3` range, [ws 8.22.0](https://github.com/websockets/ws/releases/tag/8.22.0)), React 19.3.0 (hooks: useEffectEvent, useSyncExternalStore, Activity, ViewTransition estable, Fragment Refs, `browser()` API, Trusted Types, [React 19.3.0 CHANGELOG](https://github.com/facebook/react/blob/main/CHANGELOG.md)), viem 2.56.7 (2.57.3 en dist-tag `latest`; el caret `^2.56.7` SÍ incluye 2.57.x — el proyecto resuelve 2.56.7 solo por lockfile + `--frozen-lockfile`; breaking changes 2.57: entrypoints modulares eliminados, `logIndex`/`transactionIndex` bigint→number, [viem 2.57 migration](https://github.com/wevm/viem/blob/main/site/pages/docs/migration-guide.mdx)), zod 4.6.x (4.6.5 latest, [zod 4.6.5](https://github.com/colinhacks/zod/releases/tag/v4.6.5); 4.6 introdujo `__proto__` hardening, `Unicode code point counting`, stricter formats), TanStack Query 5.103.1 (5.104.1 latest, chore only, [TanStack query 5.104.1](https://github.com/TanStack/query/releases)).

### Deltas desde verificación previa

| Package | Antes | Ahora | Breaking? |
|---------|-------|-------|-----------|
| ws | 8.21.3 | 8.21.3 (8.22.0 en `^` range) | No — `protocols` option, fix close args ([ws 8.22.0](https://github.com/websockets/ws/releases/tag/8.22.0)) |
| React | 19.3+ | 19.3.0 estable | No — features nuevas: [ViewTransition estable](https://github.com/facebook/react/blob/main/CHANGELOG.md), Fragment Refs, `browser()` API, Trusted Types |
| viem | 2.56.7 | 2.56.7 (2.57.3 en dist-tag `latest`; SÍ incluido en caret `^2.56.7`) | Sí dentro de range (caret): modularized entrypoints, `logIndex`/`transactionIndex` bigint→number ([viem 2.57](https://github.com/wevm/viem/blob/main/site/pages/docs/migration-guide.mdx)); el proyecto fija 2.56.7 por `pnpm-lock.yaml` + `--frozen-lockfile` |
| zod | 4.5.4 | 4.6.x (proyecto: `^4.6`) | No — 4.6.x patch-level hardening ([zod 4.6.5](https://github.com/colinhacks/zod/releases/tag/v4.6.5)) |
| TanStack Query | 5.103.1 | 5.103.1 (5.104.1 chore) | No — chore only ([TanStack query 5.104.1](https://github.com/TanStack/query/releases)) |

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

> Inbound validation → `data-validation-patterns` (Zod 4 schemas). Hook trusts shape after boundary parse. Fast paths zod 4.5 (`z.validate` pre-check, `z.compile` + caveat CSP en producción de `apps/web`) → §0 "zod 4.5".

---

## 3. useWebSocket Hook — API

```typescript
import { useEffect, useRef, useCallback, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useSignMessage } from "wagmi";

export function useWebSocket() {
  const wsRef = useRef(null);
  const [state, setState] = useState("disconnected");
  const queryClient = useQueryClient();
  const { signMessageAsync } = useSignMessage();

  // Reconnection with exponential backoff
  const reconnect = useCallback(() => {
    // ... connect logic with exponential backoff
  }, []);

  // SIWE authentication on connect
  const authenticate = useCallback(async () => {
    const nonceRes = await fetch("/api/ws-nonce");
    const nonce = await nonceRes.json();
    const signature = await signMessageAsync({ message: nonce });
    wsRef.current.send(JSON.stringify({ type: "siwe_auth", payload: signature }));
  }, [signMessageAsync]);

  return { state, sendMessage, reconnect };
}
```

- Auto-reconnect: exponential backoff + decorrelated jitter
- SIWE auth: primer mensaje despues de conectar
- Message queue para estado offline

## 4. WebSocketProvider

Proveedor de contexto WS con:
- Auto-reconnect con circuit breaker
- Message queue para offline
- BroadcastChannel para multi-tab coordination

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

WebSocket is browser-only → mark file `"use client"`. StrictMode double-mount is handled by the existing cleanup chain: `abortRef.current?.abort()` + `wsRef.current?.close()` + `mountedRef.current` guard in `onclose` prevent spurious reconnects on re-mount.

---

## 7. Page Visibility + Circuit Breaker (summary)

After `maxAttempts` consecutive failures, the hook enters circuit-breaker OPEN state and waits `circuitOpenMs` before retrying. Tab-hidden detection delays close by `visibilityDelayMs` (5s default) to avoid churn on brief tab switches.

### Page Visibility API + WebSocket exemptions

Browsers throttle timers in background tabs, but **WebSockets and WebRTC are EXEMPTED** from this throttling ([MDN — Page Visibility API](https://developer.mozilla.org/en-US/docs/Web/API/Page_Visibility_API)). However, the visibility API is still useful for UX:

- **Background tab**: The WS connection stays alive (browser exemption), but React's `requestAnimationFrame` and some timers may be throttled. The hook's `setTimeout`-based reconnect backoff may be delayed — use the visibility `visibilitychange` event to immediately attempt reconnect when the tab becomes visible again (instead of waiting for a backoff timer).
- **Mobile**: Background tabs may have stricter throttling. The `visibilityDelayMs` should be lower on mobile (2s vs 5s desktop) to reconnect faster when the user returns.

**Defaults:** `maxAttempts=10`, `circuitOpenMs=60_000`, `visibilityDelayMs=5_000`. Tuning checklist, interaction matrix, mobile considerations → `references/visibility-circuit.md`.

### React 19.3 `browser()` API

El `browser()` guard de React 19.3 simplifica el check de entorno del cliente sin necesidad de try/catch o `typeof window`:

```typescript
import { browser } from 'react';

if (browser()) {
  // browser-only code — no SSR leak
  const channel = new BroadcastChannel('cryptoduels-tabs');
}
```

Útil en `WebSocketProvider` para envolver BroadcastChannel creation sin check manual. Ver [React 19.3 CHANGELOG](https://github.com/facebook/react/blob/main/CHANGELOG.md).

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

1. **Connection state is now tearing-proof** in transitions. `useSyncExternalStore(subscribe, getSnapshot)` wrapping connection state (connecting/authenticating/connected/reconnecting/disconnected) will NOT cause stale UI during concurrent interactions (e.g., a player clicks "reject duel" while WS is in reconnecting state — React 19.2 ensures they see a consistent snapshot).

2. **BroadcastChannel multi-tab state** — The `enabled` flag (leader election output) is read by multiple components. Encapsulating it as `useSyncExternalStore` + `getServerSnapshot: () => false` prevents hydration mismatch and tearing in SSR transitions.
   - `subscribe` → listens for `storage` event on BroadcastChannel, emits on leader change.
   - `getSnapshot` → returns current `enabled` value.
   - `getServerSnapshot` → returns `false` (server has no BroadcastChannel).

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
