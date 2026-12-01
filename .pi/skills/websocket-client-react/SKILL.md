---
name: websocket-client-react
description: React WebSocket client hook for CryptoDuels — useWebSocket with auto-reconnect (exponential backoff + decorrelated jitter), SIWE authentication (post-connect first-message), typed discriminated-union messages from packages/shared, state machine connecting|authenticating|connected|reconnecting|disconnected, offline message queue, optimistic updates with correlation IDs, wallet-aware reconnect, WebSocketProvider, SSR safety, StrictMode double-mount, useEffectEvent (React 19.2+), useSyncExternalStore (React 19), AbortSignal bridge, Page Visibility, circuit breaker, BroadcastChannel multi-tab (described, not implemented), React Activity API — WS must live above the boundary (described, not implemented). Peer server note — ws < 8.23.0 Ping-flood memory DoS (GHSA-37g9-w4hg-h9qr / CVE-2026-140009).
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
  verified: 2026-11-24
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

> Verificado: 2026-11-17 — React 19.3.1 (pin del repo `^19.3.1`; [React 19.3.1 release](https://github.com/facebook/react/releases/tag/v19.3.1); [19.3.0 CHANGELOG](https://github.com/facebook/react/releases/tag/v19.3.0)), Next.js 16.4.5 (pin del repo en `apps/web/package.json`), **ws ^8.23.0 en `apps/worker` con `maxPendingAutoPongs: 10` activo — DoS de Ping-flood resuelto, §0.1**, viem 2.57.16 exacto sin caret (los 5 `package.json`: un `pnpm update` no lo mueve; cero cambios en `viem/siwe` que afecten al hook), zod 4.6.7 ([zod 4.6.7](https://github.com/colinhacks/zod/releases/tag/v4.6.7); 4.6.x hardening), wagmi `^2` (bloqueado por el peer `wagmi 2.x / viem 2.x` de `@sky-mavis/tanto-widget` 0.0.5), TanStack Query `^5.107.1` ([TanStack query releases](https://github.com/TanStack/query/releases)). **Worker scope**: este WS apunta al worker en Railway (process.env.NEXT_PUBLIC_WS_URL), NO a un RPC blockchain — el sunset de Skynet/endpoints de Ronin NO afecta al WS del worker.
>
> **El cliente del hook es la WebSocket API nativa del navegador, no el paquete `ws`.** Las versiones de `ws` aparecen aquí porque el peer de este hook es el servidor `apps/worker`.

## 0. Versions & Last Update

> **Verificado 2026-11-24:** al día en el cliente (`react` ^19.3.1, `viem` 2.57.16 exacto, `zod` 4.6.7, `@tanstack/react-query` ^5.107.1, `next` 16.4.5) y en el servidor (`ws` ^8.23.0 + `maxPendingAutoPongs: 10`, §0.1). Nota nueva de plataforma: bfcache (§7.1).

### Deltas desde verificación previa (2026-11-10 → 2026-11-17)

| Package | Antes | Ahora | Impacto en este hook |
|---------|-------|-------|----------------------|
| ws (server, `apps/worker`) | 8.22.2 "latest" | **8.23.0** ([release](https://github.com/websockets/ws/releases/tag/8.23.0)) | **CRÍTICO para el par cliente↔servidor, no para el código del hook** — DoS de agotamiento de memoria por flood de Ping; el pin del repo queda vulnerable (§0.1) |
| ws backports | — | 7.5.14 / 6.2.7 / 5.2.8 ([7.5.14](https://github.com/websockets/ws/releases/tag/7.5.14)) | Ninguno: el repo usa la línea 8.x |
| React | 19.3.1 | 19.3.1 (sin cambio) | Ninguno |
| viem | 2.56.7 (en este doc) | **2.57.16 exacto** en los 5 `package.json` | Ninguno en `viem/siwe`; el pin sin caret elimina el riesgo de que un `pnpm update` traiga 2.58.x |
| Next.js | 16.4.3 | 16.4.5 (pin del repo) | Ninguno — patch de la línea 16.4 |

### Deltas desde 2026-11-17 → 2026-11-24

- `ws` en `apps/worker`: subido de `8.22.2` a `^8.23.0` y se fija `maxPendingAutoPongs: 10` en el constructor de `WebSocketServer` (`apps/worker/src/ws/server.ts:49`; test DF.4 en `apps/worker/src/ws/server-dos-defense.test.ts`) → el servidor ya no está en rango vulnerable; §0.1 queda como documentación del límite.
- MDN ([WebSockets API](https://developer.mozilla.org/en-US/docs/Web/API/WebSockets_API), modificado 2026-11-12): recomendación nueva de bfcache — un socket abierto puede impedir que el navegador añada la página al bfcache → cerrar el WS al terminar la página y reabrirlo en `pageshow`. Salida documentada para backpressure: WebTransport (no `WebSocketStream`, que no es estándar) → §7.1 y §3.
- `viem` latest 2.58.4: sin impacto (pin exacto 2.57.16 sin caret; los hardenings de SIWE de 2.58.1–3 pertenecen a `siwe-authentication`, no a esta skill).

### Deltas desde 2026-11-24 → 2026-12-01

- `ws` (servidor): **8.23.1** (2026-11-27, [release](https://github.com/websockets/ws/releases/tag/8.23.1)) — hardening no-breaking del handshake: solo acepta window-bits RFC-7692 y valores válidos de `Sec-WebSocket-Version`. El pin del repo `^8.23.0` lo cubre; sin cambio en el hook.
- DoS ping-flood (§0.1) ahora con advisory oficial citable: [GHSA-37g9-w4hg-h9qr](https://github.com/websockets/ws/security/advisories/GHSA-37g9-w4hg-h9qr) (High, **CVE-2026-140009**). Dos advisories más de mayo 2026 (fragmentos pequeños; memoria no inicializada) también superados por el pin — [índice de advisories](https://github.com/websockets/ws/security/advisories).
- `jose` 6.2.19 disponible upstream ([releases](https://github.com/panva/jose/releases)) — parches de endurecimiento. El repo pinkea `jose 6.2.15` exacto en `apps/worker`: **sin acción**, no se exige 6.2.19 aquí (el pin del repo manda; el tratamiento de jose vive en `siwe-authentication`).
- `zod` 4.6.7 sigue siendo la última publicada ([npm](https://registry.npmjs.org/zod/latest)) — pin al día.
- SIWE: [EIP-4361](https://eips.ethereum.org/EIPS/eip-4361) estado **Final** (ABNF exige `chain-id` y `version: 1`; nonce ≥ 8 alfanuméricos) y [ERC-6492](https://eips.ethereum.org/EIPS/eip-6492) **Final** — verificación counterfactual para smart wallets no desplegadas; `viem verifyMessage` maneja el wrapper ERC-6492 automáticamente ([ref Base](https://docs.base.org/base-account/reference/core/capabilities/signInWithEthereum)). El flujo del hook no cambia; detalle completo → `siwe-authentication` skill.

### 0.1 `ws` < 8.23.0: DoS de memoria por flood de Ping (afecta al worker, no al navegador)

[ws 8.23.0](https://github.com/websockets/ws/releases/tag/8.23.0) (2026-11-12) corrige un **remote memory exhaustion DoS**: un peer malicioso inunda con frames Ping mientras deja de leer, y el otro extremo acumula sin límite los Pong auto-generados hasta morir por OOM. Afecta a 8.x, 7.x, 6.x y 5.x. **Advisory oficial**: [GHSA-37g9-w4hg-h9qr](https://github.com/websockets/ws/security/advisories/GHSA-37g9-w4hg-h9qr) (High, **CVE-2026-140009**); parcheado en 8.23.0 = floor del pin del repo. Dos advisories adicionales de mayo 2026 (fragmentos pequeños; memoria no inicializada) también quedan superados por el pin ([índice](https://github.com/websockets/ws/security/advisories)).

- **Fix**: nueva opción `maxPendingAutoPongs` (default **60**; al excederse, la conexión se termina por la fuerza; `0` desactiva el límite) — [doc/ws.md](https://github.com/websockets/ws/blob/master/doc/ws.md), disponible como opción de cliente y de `WebSocketServer`.
- **Mitigación en versiones vulnerables** (según el propio release): rate-limiting + heartbeats, o `autoPong: false` donde exista.
- **Estado del repo (resuelto 2026-11-24)**: `apps/worker/package.json` fija `"ws": "^8.23.0"` y `apps/worker/src/ws/server.ts:49` fija `maxPendingAutoPongs: 10` (por debajo del default 60; `0` lo desactivaría y reabriría el DoS) → el **servidor** está fuera de rango vulnerable y el ataque queda acotado a O(1) por socket. Cobertura de tests: DF.4 en `apps/worker/src/ws/server-dos-defense.test.ts`. El hook del navegador no usa `ws`, así que el cliente no cambia una línea. 8.23.1 (2026-11-27, [release](https://github.com/websockets/ws/releases/tag/8.23.1)) endurece además el handshake (window-bits RFC-7692, `Sec-WebSocket-Version` estrictos) — cubierto por `^8.23.0`.
- **Por qué aguanta miles de concurrentes**: un worker con N conexiones y `maxPendingAutoPongs` acotado convierte un ataque de OOM (proceso caído = todos los duelos activos perdidos) en un cierre de la conexión abusiva, coste O(1) por socket.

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

The actual implementation lives in `apps/web/src/ws/hooks/useWebSocket.ts` (400 lines):

```typescript
// apps/web/src/ws/hooks/useWebSocket.ts (imports)
import { useEffect, useEffectEvent, useRef } from 'react';
import { useAccount, useConnectorClient, useSignMessage } from 'wagmi';
```

Key implementation details (evidence: `useWebSocket.ts`):

- **State**: uses `useSyncExternalStore` via `useConnectionState()` hook in `connection-store.ts` — NOT `useState` (§4 below). Five states: `connecting | authenticating | connected | reconnecting | disconnected`.
- **SIWE auth**: post-connect first message (EIP-4361, estado **Final** — [EIP](https://eips.ethereum.org/EIPS/eip-4361): exige `chain-id`, `version: 1`, nonce ≥ 8 alfanuméricos). Fetches nonce → `useSignMessage` signs → sends to server. Para smart contract wallets, la verificación del servidor usa EIP-1271 / [ERC-6492](https://eips.ethereum.org/EIPS/eip-6492) (Final) y `viem verifyMessage` resuelve el wrapper 6492 automáticamente — el hook solo firma y envía (detalle → `siwe-authentication`). Resume token persistence via `ws-siwe-auth.ts`.
- **Auto-reconnect**: exponential backoff with decorrelated jitter (`ws-backoff.ts`), max 10 attempts, circuit breaker (30s open cooldown).
- **Message queue**: `ws-message-queue.ts` with TTL eviction, flush on reconnect, backpressure cap (64 KB bufferedAmount). El cap no es un lujo: la WebSocket API del navegador **no expone backpressure** y `WebSocketStream` sigue experimental y sin estandarizar — no es una opción de producción ([MDN WebSocket](https://developer.mozilla.org/en-US/docs/Web/API/WebSocket), [MDN WebSocketStream](https://developer.mozilla.org/en-US/docs/Web/API/WebSocketStream)). Si el backpressure llegase a ser un bottleneck real, la salida documentada por MDN (2026-11-12) es **WebTransport**, no `WebSocketStream` — para el volumen de mensajes de dominio de CryptoDuels (duelos P2P) la WS estándar sigue siendo correcta y no se cambia. `bufferedAmount` + cola acotada es el único freno disponible, y es lo que impide que un tab lento acumule memoria por miles de mensajes.
- **Correlation IDs**: pending request tracking with 10s timeout (`CLIENT_REQUEST_TIMEOUT_MS`). F2 bug fix: resolved requests clear timeout immediately to prevent spurious timeout.
- **Keepalive**: `useEffectEvent` for ping interval — no re-arm on deps change.
  - Límite documentado del API: la identidad de la función devuelta por `useEffectEvent` **cambia en cada render por diseño**, solo puede invocarse **desde dentro de un efecto**, y **no es un mecanismo para saltarse el array de dependencias** de un efecto ([react.dev](https://react.dev/reference/react/useEffectEvent)). Es correcto usarla para el handler estable y omitirla de deps (el linter la ignora); es un bug usarla para "arreglar" un efecto cuyas deps reales (p. ej. `url`, `address`) sí deben re-ejecutarlo.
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

- **Background tab**: el socket no muere por el throttling de timers (los WebSockets están **exentos** de esa throttling, [MDN](https://developer.mozilla.org/en-US/docs/Web/API/Page_Visibility_API)) — pero el hook **sí lo cierra** a propósito tras `visibilityDelayMs` para liberar el slot del worker, y en móvil el proceso entero puede suspenderse. Lo que el throttling sí congela es el `setTimeout` del backoff: por eso el listener de `visibilitychange` reconecta de inmediato al volver, en vez de esperar a un timer congelado. **Evidence**: `useWebSocket.ts:383-384` — `visibilitychange` listener clears backoff timer on `visible`.
- **Mobile**: Background tabs may have stricter throttling. The `visibilityDelayMs` should be lower on mobile (2s vs 5s desktop) to reconnect faster when the user returns.

**Defaults:** `maxAttempts=10`, `circuitOpenMs=30_000`, `visibilityDelayMs=5_000`. Tuning checklist, interaction matrix, mobile considerations → `references/visibility-circuit.md`.

### 7.1 bfcache — no bloquear la caché back/forward (MDN, 2026-11-12)

[MDN — WebSockets API](https://developer.mozilla.org/en-US/docs/Web/API/WebSockets_API) (modificado 2026-11-12) documenta: si la página tiene una conexión WebSocket **abierta**, el navegador **puede no añadirla al bfcache**; la práctica recomendada es cerrar la conexión cuando el usuario termina con la página.

- El cierre actual por `visibilitychange` (§7) **no cubre esto**: al navegar atrás/adelante la página se congela de inmediato y el timer de `visibilityDelayMs` (5s) no llega a disparar, así que el socket vivo bloquea la entrada al bfcache.
- **Recomendación práctica — PREVISTA, NO IMPLEMENTADA** en el código actual de `apps/web/src/ws/`: cerrar el WS en `pagehide` y reabrirlo en `pageshow` cuando `event.persisted` es `true`:

```typescript
// Patrón MDN — previsto, no implementado
window.addEventListener('pagehide', (e) => { if (!e.persisted) ws.close(); });
window.addEventListener('pageshow', (e) => { if (e.persisted) connect(); });
```

- **Criterio de adopción**: es documentación, no obligación — CryptoDuels no está en producción real todavía. Se adopta (o sube a patrón exigido en `references/rules.yaml`) cuando haya navegación back/forward medible con bfcache (p. ej. lobby → duel → lobby). No convertir esta nota en gate sin ese dato.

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

## 9. React Activity API — qué preserva y qué mata en el ciclo WS

<Activity> (React 19.2 stable, [doc](https://react.dev/reference/react/Activity)) oculta children con `display: none` en lugar de desmontarlos. **Pero ocultar no es congelar**: al pasar a `hidden` React **destruye los Effects del subárbol** ("It will also destroy their Effects, cleaning up any active subscriptions") y al volver a `visible` los **re-crea**; el state del componente y el DOM sí se preservan. La propia doc lo resume: *"conceptualmente, deberías pensar en las Activities `hidden` como desmontadas"*.

**Consecuencia directa para `useWebSocket`:** si el hook vive *dentro* de un `Activity` hidden, su cleanup corre → `abortRef.abort()` + `ws.close()` → la conexión se cae y el SIWE se renegocia al volver. Activity **no** mantiene el WebSocket vivo. La conexión tiene que vivir **por encima** de la frontera.

### El patrón correcto: conexión arriba, pantallas dentro

```tsx
// apps/web/src/app/layout.tsx — la conexión NUNCA está dentro de un Activity
<WebSocketProvider>            {/* useWebSocket aquí: sobrevive a los cambios de tab */}
  {children}
</WebSocketProvider>

// pantalla con tabs, ya dentro del provider
<Activity mode={tab === "lobby" ? "visible" : "hidden"}>
  <LobbyScreen />              {/* consume el store del provider, no abre WS */}
</Activity>
<Activity mode={tab === "duel" ? "visible" : "hidden"}>
  <DuelScreen />
</Activity>
```

Lo que sí gana CryptoDuels con esta combinación:

1. **Cambio de tab sin reconexión** — el socket vive en el provider, así que el ciclo `visibilityDelayMs` → backoff → handshake `nonce` → SIWE no se dispara al cambiar de pantalla. Las pantallas dentro de `Activity` solo se desuscriben y resuscriben del store (`useSyncExternalStore`, §8), coste O(1) por pantalla: por eso esto escala a miles de tabs concurrentes sin multiplicar handshakes.
2. **State de UI preservado** — scroll, filtros, `lastSeq` del provider, cola de mensajes: nada se reconstruye al volver al tab.
3. **Effects sin fugas** — lo que queda dentro del `Activity` (timers de animación, listeners de DOM) se limpia de verdad al ocultarse. Eso es una ventaja, no un efecto colateral: las animaciones de `DuelScreen` dejan de correr en background.

### Trampas concretas

- **`useWebSocket` dentro del `Activity`** → cierra el WS en cada cambio de tab y reabre con nuevo `nonce`+firma. Es el bug que este apartado existe para evitar.
- **Pre-render de un `Activity` hidden en el primer render**: los children se pre-renderizan **sin montar Effects**, así que no abren una segunda conexión. Correcto por diseño; no añadas un guard manual de "ya estoy conectado".
- **Nada de `mode={undefined}`**: el default es `visible`.

### Activity + ViewTransition (estable en 19.3)

React 19.3.0 hizo `<ViewTransition>` estable (ya no Canary). Se combina con Activity para animaciones enter/exit mientras el provider mantiene la conexión:

```tsx
<Activity mode={visible ? "visible" : "hidden"}>
  <ViewTransition enter="auto" exit="auto">
    <DuelScreen />
  </ViewTransition>
</Activity>
```

### When NOT to use Activity

- When switching between **different players** (`BroadcastChannel` leader handles single-tab)
- Cuando el subárbol **debe** reiniciarse de cero al volver (partida nueva) — ahí el unmount es la semántica correcta
- When memory constraint is critical — Activity keeps DOM nodes alive

**Nota**: `Activity` no está implementado en el código actual de `apps/web/src/`. `LiveActivityFeed` es un componente de UI que consume un feed de actividad, no usa `<Activity>` de React. **Patrón recomendado pero no implementado**. Detalle ampliado y checklist → `references/activity-tab-switching.md`.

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

> Verificado 2026-11-24. `ws` ^8.23.0 + `maxPendingAutoPongs: 10` (§0.1, resuelto) · bfcache MDN 2026-11-12 (§7.1, previa) · React 19.3.1 · `viem` 2.57.16 exacto · `next` 16.4.5 · `@tanstack/react-query` ^5.107.1 · GGA: React Compiler (sin `useMemo`/`useCallback` para handlers WS), cero hex literals, `min-h-[100dvh]`.
