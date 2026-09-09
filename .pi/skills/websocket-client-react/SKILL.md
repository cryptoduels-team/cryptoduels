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

> Verificado: 2026-09-01 — React 19.2.8 (useEffectEvent estable, Activity API, useSyncExternalStore tearing-safe en transitions, Performance Tracks), ws 8.21.3 (permessage-deflate validation, fragment counter fix), viem 2.56.1 (breaking solo en `viem/tempo` — cero impacto en `viem/siwe`), zod 4.5.4 (`z.compile`/`z.validate` para validación WS — con caveat CSP en producción), wagmi 3.7.7 (migration path desde 2.x), TanStack Query 5.102.8 (5.102.6–8 sin entradas de changelog). **Worker scope**: este WS apunta al worker en Railway (process.env.NEXT_PUBLIC_WS_URL), NO a un RPC blockchain — el sunset de Skynet/endpoints de Ronin NO afecta al WS del worker.

## 0. Versions & Last Update

| Library | Current | Latest | Changed |
|---------|---------|--------|---------|
| ws | 8.21.3 ✓ | 8.21.3 | Security fixes: permessage-deflate `client_max_window_bits` validation ([e97a20e](https://github.com/websockets/ws/commit/e97a20eaa6f2ad7969419eed732a506453251eb9)), fragment counter race condition ([18bcb11](https://github.com/websockets/ws/commit/18bcb11afa5ecebb7b1e33fc359acd5b7c7fcc9b)). No impact en hook cliente (browser WebSocket nativo, no pasa por ws). |
| viem | ^2.55.19 ✓ | 2.56.1 | **2.56.0 (2026-08-26) / 2.56.1 (2026-08-31):** los unicos breaking changes (#5040) estan scopeados a `viem/tempo` (`Abis.abis`→`Abis.all`, exports de `viem/tempo/zones` movidos a `viem/tempo`, factories curried de Zone → `Zone.from`) — cero impacto en `viem/siwe` ni en el hook WS ([viem@2.56.0](https://github.com/wevm/viem/releases/tag/viem%402.56.0)). El `^2.55.19` declarado ya resuelve a 2.56.x. Nota: CryptoDuels usa `viem/siwe` (`createSiweMessage`/`parseSiweMessage`/`verifySiweMessage`), NO el paquete npm `siwe` — su 3.0.0 renombro `validate()`→`verify()` pero no nos afecta ([siwe-parser v3.0.0](https://github.com/spruceid/siwe/releases/tag/siwe-parser-v3.0.0)). CRITICO (historico): SIWE security fix (#4990, v2.55.16) — `parseSiweMessage` retornaba `Invalid Date` para timestamps inválidos (ej. `Expiration Time: never`), y las comparaciones en `validateSiweMessage` contra `Invalid Date` son siempre `false`, saltándose TODA la validacion de expiracion/not-before. Patched con validacion RFC 3339 estricta y fail-closed. Ver [viem 2.55.16](https://github.com/wevm/viem/releases/tag/viem%402.55.16) y [PR #4990](https://github.com/wevm/viem/pull/4990). Impacto en WS: la autenticacion SIWE del hook cliente ahora es robusta contra tokens con timestamps malformados. Otros patches en el rango: nonce expiring fix (#4967, 2.55.13), withRetry hanging fix (#4949, 2.55.11), `simulateCalls` asset discovery (#4997, 2.55.16), Isthmus operator fee fix (#4290, 2.55.17), breaking Tempo Earn param rename (#5016, 2.55.18). |
| wagmi | 2.x ✓ | 3.7.7 ([npm registry](https://registry.npmjs.org/wagmi)) | v3 released — shifts from batteries-included to fine-grained connector deps. Minimum TS 5.9.3. See [migrate-from-v2-to-v3](https://wagmi.sh/react/guides/migrate-from-v2-to-v3). For CryptoDuels: WS hook is wagmi-agnostic; `useAccount`/`useSignMessage`/`useReadContract` APIs remain stable across v2→v3. Plan upgrade when ready for connector management changes. |
| TanStack Query | 5.102.5 ✓ | 5.102.8 | `partialMatchKey` array perf fix (#11084, 5.101.x). Migracion de 5.101→5.102: sin breaking changes que afecten a CryptoDuels. 5.102.6–5.102.8 (2026-08-26/27) no contienen entradas de changelog — solo dependency bumps ([query-core@5.102.8](https://github.com/TanStack/query/releases/tag/%40tanstack%2Fquery-core%405.102.8)). |
| zod | ^4.5 ✓ (worker + shared) | 4.5.4 | Feature release 4.5.0 (2026-08-28) sin breaking changes declarados; 4.5.1–4.5.4 son fixes (ej. #6497 `toJSONSchema` keys numericas de records). Nuevos fast paths para validacion de frames WS: ver subsection zod 4.5 abajo ([zod v4.5.0](https://github.com/colinhacks/zod/releases/tag/v4.5.0)). |

### Linter — eslint-plugin-react-hooks v6

React 19.2 ships with **eslint-plugin-react-hooks v6** which introduces a new recommended preset with flat config and new React Compiler rules ([React 19.2 blog](https://react.dev/blog/2025/10/01/react-19-2)).

For CryptoDuels:
- **`exhaustive-deps`** now respects `useEffectEvent` automatically — no need for `// eslint-disable-next-line` comments on WS handlers.
- **`react-hooks/extraneous-deps`** — new rule that catches dependencies that are read but never used in effects (useful for `connectRef` cleanup).
- **`react-hooks/consistent-list-deps`** — new rule for consistent dependency list formatting.
- **React Compiler preset** — enables `react-hooks/exhaustive-deps` in "relaxed" mode when React Compiler is active, since the compiler handles automatic memoization.

**Action**: ensure `eslint-plugin-react-hooks@^6` in devDependencies and use the new flat config preset (`@react-hooks/flat-config-preset`) in `apps/web/eslint.config.mjs`.

### breaks ws 8.21.3

- ws 8.21.3: security fix para permessage-deflate `client_max_window_bits` validation ([e97a20e](https://github.com/websockets/ws/commit/e97a20eaa6f2ad7969419eed732a506453251eb9)). Mejora de seguridad para el lado servidor — no afecta al hook cliente en React porque WebSockets nativos del browser no pasan por ws.
- ws 8.21.2/8.21.3: fixed fragment counter race condition ([18bcb11](https://github.com/websockets/ws/commit/18bcb11afa5ecebb7b1e33fc359acd5b7c7fcc9b)). Race condition en el conteo de fragmentos — aplica a infraestructura del worker ws server, no al hook cliente de React.
- ws 8.21.1: `maxBufferedChunks` y `maxFragments` default values reducidos. Fragmentos vacios ahora cuentan hacia el limite — si el worker envia ws.messages fragmentadas (partidas por el protocolo), el nuevo limite podria rechazar fragmentos vacios (según [a2f4e7c046c](https://github.com/websockets/ws/commit/a2f4e7c046c2112bbce6fef39a083dac77d6f0d2)). Si se produce un problema: asegurar que `perMessageDeflate: false` en client-side (por defecto en ws.js) y revisar que los mensajes no se fragmenten. No afecta al hook cliente en React porque WebSockets nativos del browser no exponen el limite de fragmentos.
- ws 8.21.0: vulnerability de memory exhaustion DoS fija por Nadav Magier [2b2abd458a1b6](https://github.com/websockets/ws/commit/2b2abd458a1b647d0b6033bd62a619c36189839a). Aplicable a infraestructura del worker (servidor ws), no al hook cliente de React.

### viem patches (2.55.11 → 2.55.19)

- **CRITICO: SIWE RFC 3339 fix** (#4990, v2.55.16): `parseSiweMessage` retornaba `Invalid Date` para timestamps inválidos (ej. `Expiration Time: never`). Las comparaciones `if (message.expirationTime && time >= message.expirationTime)` contra `Invalid Date` son siempre `false` → la validacion de expiracion/secrecion se saltaba. Patched: validacion RFC 3339 estricta en timestamps crudos, fail-closed para `time` inválida. **Impacto en CryptoDuels**: la autenticacion SIWE del hook WS es ahora robusta contra tokens con timestamps malformados. Ver [PR #4990](https://github.com/wevm/viem/pull/4990).
- #4967 (2.55.13): nonce expiring fix — manejo correcto de expiracion de nonces. Impacto minimo en WS cliente (el WS maneja su propio ciclo de auth, no depende de viem nonces). Ver [viem 2.55.13](https://github.com/wevm/viem/releases/tag/viem%402.55.13).
- #4949 (2.55.11): withRetry hanging fix — mejora la fiabilidad de retry operations. Impacto indirecto: si el hook cliente usa viem operations de fondo (p.ej. para on-chain reads post-auth), retry es mas fiable. Ver [viem 2.55.11](https://github.com/wevm/viem/releases/tag/viem%402.55.11).
- #4997 (2.55.16): `simulateCalls` asset discovery across reverting/malformed tokens. Impacto nulo en WS.
- #4290 (2.55.17): Isthmus upgrade operator fee fix — usa `getOperatorFee` del Gas Price Oracle. Impacto nulo para CryptoDuels (Ronin, no Isthmus).
- #5016 (2.55.18): **Breaking(viem/tempo)**: rename `recoveryRecipient` → `tempoRefundRecipient`. Impacto nulo (Tempo no es relevante para CryptoDuels).

### TanStack Query perf fix (5.101.x → 5.102.5)

- #11084: optimizacion de `partialMatchKey` para arrays — performance improvement en queries con keys array. Impacta directamente a las invalidaciones de este hook cuando se usan arrays como queryKey (p.ej. `['balance', address]`). Para inflexiones post-upgrade: verificar que las invalidaciones en §16 usen `queryKey` exacto (no prefix match innecesario) cuando la performance sea critica.
- **5.101 → 5.102 migration**: sin breaking changes que afecten a CryptoDuels. El hook usa TanStack Query solo para invalidaciones via `queryClient.invalidateQueries/setQueryData` — ambas APIs estables.

### zod 4.5 — fast paths para validación de mensajes WS (2026-08-28)

zod es la frontera de validación de mensajes WS (`packages/shared/src/schemas/ws-messages.ts`; redacción de schemas → `data-validation-patterns`). Un frame = un parse en el hot-path de un duelo activo. Fuentes: [zod v4.5.0 release](https://github.com/colinhacks/zod/releases/tag/v4.5.0), [docs AOT compilation](https://zod.dev/compile).

- **`z.validate(schema, data)`** → booleano sin construir `ZodError`: "up to 16x faster than `.safeParse().success`" en input inválido ([release](https://github.com/colinhacks/zod/releases/tag/v4.5.0), #6471). Ideal como pre-check barato de frames crudos: descartar basura (fuzzing, proxy que inyecta ruido) antes de pagar el parse completo con errores granulares.
- **`z.compile(schema)`** → fast path AOT: genera JS plano sin bucles vía `new Function()`, ~3–9x más rápido en objetos/unions; cae al parser normal en input inválido sin perder fidelidad de errores ([docs](https://zod.dev/compile)).
  - **⚠️ Limitación CSP CryptoDuels**: `z.compile` necesita `new Function()`, no disponible en entornos CSP/no-eval ([docs](https://zod.dev/compile)). El CSP de `apps/web` en producción es nonce + `strict-dynamic` con `'unsafe-eval'` SOLO en dev (`apps/web/src/security/csp/csp-config.ts:38`) → en el browser de producción `z.compile()` devuelve el schema sin compilar (degradación silenciosa, cero ganancia). El beneficio real es en `apps/worker` (Node, sin CSP).
  - Schemas derivados (`.refine()`, `.extend()`, `.optional()`, `.meta()`) devuelven schemas **sin compilar** — compilar siempre el schema final, nunca un intermedio ([docs](https://zod.dev/compile)).
  - No compilan (devuelven el schema original): refinements/transforms/checks async, `z.xor()`, schemas recursivos, `z.coerce.*`, `.catch()` con callback. `z.compile(S, { strict: true })` lanza en vez de degradar — útil para comprobar que un schema de hot-path compitó de verdad ([docs](https://zod.dev/compile)).
  - Coste bundle: ~7 KB gzipped del compiler; tree-shake completo si nunca se llama `z.compile`/`import "zod/compile"` ([docs](https://zod.dev/compile)).
- **Failure path de `safeParse` ~7.5x más rápido** — ya no captura stack eagerly al construir `ZodError` ([release](https://github.com/colinhacks/zod/releases/tag/v4.5.0), #6316/#6450). El tráfico hostil golpea justo esa ruta.
- **9x menos memoria por schema** (`z.string()` desnudo: 7.5 KB → 784 bytes) — los schemas WS compartidos en `packages/shared` viajan en el bundle del navegador ([release](https://github.com/colinhacks/zod/releases/tag/v4.5.0)).

Cambios de comportamiento (fixes de soundness en el mismo release — un schema que dependía del comportamiento laxo puede ahora rechazar lo que aceptaba; subir zod en worker y shared a la vez):
- `z.iso.datetime()` ahora exige segundos (RFC 3339, #6457) — si el `timestamp` del envelope usa este helper, timestamps con precisión de minuto fallarán.
- `__proto__` se stripa siempre en objects/records parseados (#6386/#6354) — hardening gratis de prototype pollution para frames maliciosos en la frontera WS.

Patrón aplicado a `parseInboundMessage` (`packages/shared/src/schemas/ws-messages.ts:104`, ruta del worker — sin restricción CSP):

```typescript
// pre-check booleano (hasta 16x más barato en frames inválidos) antes del safeParse
if (!z.validate(InboundMessageSchema, raw)) {
  return { ok: false, error: "invalid frame" };
}
const result = InboundMessageSchema.safeParse(raw); // aquí sí: errores granulares para telemetry
```

Estado del proyecto (2026-09-01): `packages/shared` ya declara `zod@^4.5` y tiene `ws-messages.compile.test.ts` cubriendo paridad compilado/sin-compilar de `z.compile(InboundMessageSchema)` y `z.validate`. El hook cliente hoy solo hace `JSON.parse` del frame (`apps/web/src/ws/hooks/useWebSocket.ts:171`) — si se añade validación zod en el `onmessage` del browser, priorizar `z.validate` (sin restricción CSP) y no esperar ganancia de `z.compile` en producción.

## Context Economy

> **Lazy-load rule**: Load this skill when the task involves the React WebSocket client side (hook, provider, reconnect, SIWE from browser). For the server-side counterpart and SIWE verification, load `ws-protocol` instead. Do not load both unless working on both sides simultaneously.
>
> **References (lazy)** — load only when the topic is the active concern:
> - `references/visibility-circuit.md` → tuning Page Visibility delay or circuit breaker cooldown
> - `references/sync-external-store.md` → migrating to useSyncExternalStore, AbortSignal bridge, perf tiers by message rate
> - `references/multi-tab.md` → BroadcastChannel leader election (post-MVP)
> - `references/activity-tab-switching.md` → Activity API for tab state preservation without WS teardown

# WebSocket Client React — CryptoDuels

Auto-reconnecting, SIWE-authenticated, typed WebSocket hook for Next.js 16 App Router with React 19.

**Complementary skills (do NOT duplicate):**
- `ws-protocol` → server-side WS handler, SIWE server verification, message protocol versioning, `Sec-WebSocket-Protocol: cryptoduels-vN`
- `frontend-web3` → Wagmi setup, wallet connection, Tanto Widget
- `siwe-authentication` → full SIWE flow details, nonce lifecycle
- `data-validation-patterns` → Zod 4 schemas for inbound message validation
- `message-protocol-design` → message envelope format, correlation IDs, trace context `tc` field
- `idempotency-patterns` → correlationId scope (playerId), retry-safe operations
- `resilience-patterns` → decorrelated jitter formula details, AbortController patterns

---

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

## 3. useWebSocket Hook — API and rationale

> **Full implementation** (≈220 lines, copy-pasteable + test checklist) → `references/use-websocket-impl.md`. Read it when you actually implement or modify the hook. This section is the API surface and the design decisions that drive it.

**API surface:**

```typescript
interface UseWebSocketOptions {
  url: string;
  maxAttempts?: number;        // default: 10  — circuit-breaker trip threshold
  maxQueueSize?: number;       // default: 50  — offline outbound buffer cap
  messageTtlMs?: number;       // default: 30_000 — drop queued msgs older than this
  circuitOpenMs?: number;      // default: 60_000 — cooldown after maxAttempts
  visibilityDelayMs?: number;  // default: 5_000 — delay before close on tab hide
  enabled?: boolean;           // default: true — gate (e.g. multi-tab leader)
  onMessage?: (msg: ServerMessage) => void;
}

function useWebSocket(opts: UseWebSocketOptions): {
  state: WsConnectionState;
  send: (msg: ClientMessage) => void;  // queued if not OPEN
  lastSeq: number;                     // for server replay on reconnect
};
```

**Lifecycle skeleton (where each callout lives):**

```typescript
// connect(): runs once on wallet+enabled, again on each reconnect
// 1. abort previous AbortController, create new one      → §8 AbortSignal bridge
// 2. new WebSocket(url) + bind onopen/onmessage/onclose
// 3. onmessage flow:
//    nonce  → SIWE sign → send {type:"auth", lastSeq}    → §10 state sync
//    auth_ok → reset attempts, flushQueue, setState OK
//    auth_error → close(4002), STOP reconnecting          → §11 pitfall row
//    other → handleServerMessage(msg) via useEffectEvent  → callout below
// 4. onclose handler — discriminar por código:
//    code === 4001 (auth expiró mid-sesión) → re-firmar SIWE y reconectar con nuevo token
//    code === 4002 (auth rechazada en handshake) → STOP: setState("disconnected"), no reconectar
//    attempts >= maxAttempts → circuit OPEN               → §7 + visibility-circuit.md
//    document.hidden → defer to visibility handler        → §7
//    else → setTimeout(connect, backoffDelay(attempts))   → resilience-patterns
// NOTA: 4001 ≠ 4002. 4001 = token expiró mientras la sesión estaba activa (flujo re-auth).
//       4002 = token inválido desde el inicio (flujo normal de rechazo, no reintentar).
```

**Five design callouts** (each one is the answer to a real bug we would otherwise hit):

1. **`useEffectEvent` for `onMessage`** — Before React 19.2, putting `onMessage` in `useCallback(connect, [..., onMessage])` caused full teardown+reconnect on every parent render. `useEffectEvent` (React 19.2 stable) gives a handler that always sees the latest closure but is excluded from dep arrays by the linter. Rules: call only inside Effects, never include in deps, never pass as a prop.
2. **`abortRef` per connect** — One AbortController per connection attempt. Bridged to WebSocket via `signal.addEventListener('abort', () => ws.close())` because WebSocket has no native AbortSignal support. Enables logout/route-guard/composition (`AbortSignal.any`) without coupling cleanup to React's lifecycle. Pre-aborted check upfront because aborted signals never fire abort events.
3. **`connectRef` indirection** — `setTimeout` callbacks need the latest `connect` without putting it in the visibility effect's dep array (would create a cycle). The ref is updated on every render to point at the current `connect`.
4. **`mountedRef` guard** — Defends against StrictMode double-mount and async callbacks (auth, setTimeout) firing after unmount.
5. **`lastSeqRef` tracking** — Every inbound message with `seq` bumps the ref. Sent back inside `auth` so the server can replay missed events (`seq > lastSeq`). Server-side replay buffer lives in `ws-protocol`.

> **React Compiler 1.0 note**: React Compiler is active in CryptoDuels. Do NOT manually wrap WS callbacks in `useMemo`/`useCallback` — the compiler optimizes them. Exceptions kept manual: `send` and `flushQueue`, because they cross the WebSocketProvider boundary and the compiler cannot guarantee referential stability across context consumers in every render path. When in doubt, leave as-is and check the compiler output.

---

## 4. WebSocketProvider

```typescript
// apps/web/src/ws/WebSocketProvider.tsx
"use client";
import { createContext, useCallback, useContext, useReducer } from "react";
import { useWebSocket, WsConnectionState } from "./hooks/useWebSocket";
import type { ClientMessage, ServerMessage } from "@cryptoduels/shared";

interface WsContextValue {
  state: WsConnectionState;
  send: (msg: ClientMessage) => void;
  queuePosition: number | null;
  activeDuelId: string | null;
}

const WsContext = createContext<WsContextValue | null>(null);

export function WebSocketProvider({ children }: { children: React.ReactNode }) {
  const [gameState, dispatch] = useReducer(gameReducer, initialGameState);

  const handleMessage = useCallback((msg: ServerMessage) => {
    dispatch({ type: "WS_MESSAGE", payload: msg });
  }, []);

  const { state, send } = useWebSocket({
    url: process.env.NEXT_PUBLIC_WS_URL!,
    onMessage: handleMessage,
  });

  return (
    <WsContext.Provider value={{ state, send, ...gameState }}>
      {children}
    </WsContext.Provider>
  );
}

export function useWsContext() {
  // React 19: `use(WsContext)` es equivalente a `useContext(WsContext)` para lectura simple,
  // pero con la ventaja de que puede llamarse dentro de condicionales. Para CryptoDuels,
  // `useContext` es suficiente — `use()` tiene sentido si necesitas condicionar la lectura.
  const ctx = useContext(WsContext);
  if (!ctx) throw new Error("useWsContext must be used within WebSocketProvider");
  return ctx;
}

// gameReducer maps ServerMessage → context state. One case per relevant msg.type
// (queued → set queuePosition; duel_matched → set activeDuelId, clear queue;
// duel_resolved → clear activeDuelId). Keep it pure — no side effects.
```

> For per-selector subscriptions (avoid full re-render of all consumers on every message), see `references/sync-external-store.md`.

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

WebSocket is browser-only → mark file `"use client"`. StrictMode double-mount is handled by the existing cleanup chain: `abortRef.current?.abort()` + `wsRef.current?.close()` + `mountedRef.current` guard in `onclose` prevent spurious reconnects on re-mount.

---

## 7. Page Visibility + Circuit Breaker (summary)

After `maxAttempts` consecutive failures, the hook enters circuit-breaker OPEN state and waits `circuitOpenMs` before retrying. Tab-hidden detection delays close by `visibilityDelayMs` (5s default) to avoid churn on brief tab switches.

### Page Visibility API + WebSocket exemptions

Browsers throttle timers in background tabs, but **WebSockets and WebRTC are EXEMPTED** from this throttling ([MDN — Page Visibility API](https://developer.mozilla.org/en-US/docs/Web/API/Page_Visibility_API)). However, the visibility API is still useful for UX:

- **Background tab**: The WS connection stays alive (browser exemption), but React's `requestAnimationFrame` and some timers may be throttled. The hook's `setTimeout`-based reconnect backoff may be delayed — use the visibility `visibilitychange` event to immediately attempt reconnect when the tab becomes visible again (instead of waiting for a backoff timer).
- **Mobile**: Background tabs may have stricter throttling. The `visibilityDelayMs` should be lower on mobile (2s vs 5s desktop) to reconnect faster when the user returns.

**Defaults:** `maxAttempts=10`, `circuitOpenMs=60_000`, `visibilityDelayMs=5_000`. Tuning checklist, interaction matrix, mobile considerations → `references/visibility-circuit.md`.

---

## 8. useSyncExternalStore + AbortSignal (summary)

For tearing-free per-component subscriptions in Concurrent Mode (React 19), and for clean lifecycle composition with `AbortSignal.any()` (logout, navigation, timeout sources):

- WebSocket has no native AbortSignal support → bridge via `signal.addEventListener('abort', () => ws.close())` (already integrated in §3).
- For per-selector subs that don't re-render on every message → `useSyncExternalStore` with a module-scope WS store.
- Performance tiers by message rate: `<1/s` use `useState` (current default), `1–50/s` migrate to useSyncExternalStore, `>50/s` add ref buffer + 100ms flush, `>200/s` bypass React for hot paths.
- Suspense + WS: WebSocket is a subscription, NOT a resource → do NOT `use(wsPromise)`. Conditional render on `connectionState` instead.

### React 19.2 useSyncExternalStore tearing-safe (CRITICO)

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

`<Activity>` (React 19.2 stable, [doc](https://react.dev/reference/react/Activity)) replaces `<Suspense>` for lazy hydration and offers `display:none` state preservation that is directly relevant to WebSocket connections.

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

### Activity + ViewTransition (experimental)

React 19.2 also ships `<ViewTransition>` (Canary) which works with Activity for exit/enter animations while preserving state:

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

## 10. Connection Status UI

Map each `WsConnectionState` to a `{ label, color, pulse }` config, render in a `<span role="status" aria-live="polite">`. Spanish RAE labels — first word capitalised only:

```tsx
const STATUS_CONFIG: Record<WsConnectionState, { label: string; color: string; pulse: boolean }> = {
  connecting:     { label: "Conectando...",   color: "text-yellow-400", pulse: true  },
  authenticating: { label: "Autenticando...", color: "text-yellow-400", pulse: true  },
  connected:      { label: "Conectado",       color: "text-green-400",  pulse: false },
  reconnecting:   { label: "Reconectando...", color: "text-orange-400", pulse: true  },
  disconnected:   { label: "Desconectado",    color: "text-red-400",    pulse: false },
};
```

`role="status"` + `aria-live="polite"` is mandatory for screen readers — connection changes announce without stealing focus. See `accessibility` skill for full audit checklist.

---

## 11. State Sync on Reconnect

The hook tracks `lastSeqRef` and sends it inside the `auth` message. The server replays buffered events with `seq > lastSeq` before resuming normal delivery. Server buffer policy (TTL, bounded size, eviction) → `ws-protocol` skill.

---

## 12. Common Pitfalls

| Pitfall | Correct Pattern |
|---------|----------------|
| Creating WS in render or component body | Always inside `useEffect` with cleanup |
| Missing `mountedRef` guard on `onclose` | Guard prevents reconnect after unmount (StrictMode) |
| No jitter on backoff | Use decorrelated jitter — see `resilience-patterns` |
| `signMessageAsync` called without wallet | Gate entire connection on `isConnected && address` |
| Unlimited message queue | Cap at `maxQueueSize`, drop oldest or reject new |
| Stale messages flushed after long offline | TTL filter in `flushQueue` — skip `expiresAt < Date.now()` |
| `JSON.stringify` on BigInt values | Use `bigIntReplacer` from shared |
| `onMessage` callback recreated each render | Use `useEffectEvent` — NOT `useCallback` for WS handlers |
| Multiple WebSocket instances | Context singleton via `WebSocketProvider` |
| Reconnecting when wallet locked/disconnected | Check `isConnected` in `onclose` before scheduling |
| `useWebSocket` in SSR component | Mark file `"use client"` — `WebSocket` is browser-only |
| Auth failure → infinite reconnect loop | On `auth_error`: `ws.close(4002)` + `setState("disconnected")` |
| Tab hidden → stale reconnect attempts | Page Visibility API: pause when hidden, resume on visible |
| Server down → endless retries drain battery | Circuit breaker: stop after maxAttempts, cooldown, then auto-retry |
| `useEffectEvent` in dep array | NEVER — linter enforces. It's not a stable reference by design |
| `useEffectEvent` passed as prop | NEVER — define and call only within the same component/hook |
| Reconnect churn on brief tab switches | Delay WS close by `visibilityDelayMs` (5s) when tab hides |
| `useSyncExternalStore` with inline subscribe | Module-scope subscribe + getSnapshot — inline = resub each render |
| `use(wsPromise)` to suspend on connect | WebSocket is a subscription, NOT a resource — use conditional render |
| AbortSignal already aborted before `new WebSocket()` | Check `signal.aborted` upfront y `ws.close()` inmediatamente |
| Manual `useMemo`/`useCallback` for WS handlers | React Compiler 1.0 optimizes — leave handlers plain |
| Server envía `ping`; cliente no responde `pong` | El handler `onmessage` debe responder: `if (msg.type === "ping") send({ type: "pong" })`. Sin esto el server detecta la conexión como muerta (heartbeat 30s) y cierra. |
| Usar `react-use-websocket` en producción | Biblioteca útil para prototipos, no para CryptoDuels: no soporta re-auth (4001), message versioning, ni heartbeat custom. Implementación custom requerida. |
| Token 4001 tratado como 4002 | 4001 (auth expiró mid-sesión) → re-firmar SIWE + reconectar. 4002 (token inválido) → `setState("disconnected")`, no reconectar. Son flujos distintos. |
| TanStack Query invalidation en cada mensaje | Sólo invalidar en mensajes que cambian estado server-side (p.ej. `balance.update`). Estado efímero de UI (`queuePosition`) → `useReducer`. TanStack Query 5.101.4+ optimiza `partialMatchKey` para arrays (#11084) — priorizar queryKey exacto con prefix match cuando la performance sea critica. Ver §16. |
| Tab switch cierra WS (conditional render) | Usar `<Activity mode="hidden">` en lugar de ternario condicional — preserve DOM y conexión |
| useSyncExternalStore sin getServerSnapshot en SSR | OBLIGATORIO: `getServerSnapshot` debe devolver valor seguro (ej: `false` para connection state). Sin esto → hydration mismatch en Next.js. |
| useSyncExternalStore con subscribe inline | Módulo-scope subscribe + getSnapshot — inline resubscribe cada render, causa leaks y tears |
| `z.compile(base).refine(...)` | Los schemas derivados (`.refine`/`.extend`/`.optional`) NO heredan el fast path compilado — compilar siempre el schema final ([zod.dev/compile](https://zod.dev/compile)) |
| Esperar ganancia de `z.compile()` en `apps/web` producción | Usa `new Function()` y el CSP de producción (nonce + `strict-dynamic`, sin `'unsafe-eval'` — `apps/web/src/security/csp/csp-config.ts:38`) lo bloquea; devuelve el schema sin compilar, degradación silenciosa ([zod.dev/compile](https://zod.dev/compile)) |
| `safeParse` completo en cada frame de hot-path | Pre-check booleano con `z.validate(schema, data)` — hasta 16x más rápido en frames inválidos, sin construir `ZodError` ([zod v4.5.0](https://github.com/colinhacks/zod/releases/tag/v4.5.0)) |

---

## 13. Layout in App Router

```tsx
// app/layout.tsx — Server Component
import { WebSocketProvider } from "@/ws/WebSocketProvider";
import { Providers } from "@/providers"; // Wagmi + QueryClient + TantoProvider

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html>
      <body>
        <Providers>
          <WebSocketProvider>
            {children}
          </WebSocketProvider>
        </Providers>
      </body>
    </html>
  );
}
```

`WebSocketProvider` is `"use client"` — it becomes the client boundary. Children can be Server Components; they receive WS state via context only in their client subtrees.

---

## 14. Multi-Tab Coordination

For users with multiple tabs open, only ONE tab should hold the WebSocket. Implementation via `BroadcastChannel` leader election + `enabled` flag on the hook → `references/multi-tab.md`.

**Status:** post-MVP. Single-tab assumption is acceptable for CryptoDuels MVP. Implement only when users report duplicate-session symptoms (duplicate match prompts, double heartbeats).

---

## 15. Reference Map

| Section | Reference file | Topic |
|---------|---------------|-------|
| §3 full impl | `references/use-websocket-impl.md` | Complete hook implementation + test checklist |
| §5 optimistic | `references/tanstack-query-integration.md` | setQueryData vs invalidateQueries, backpressure |
| §6 StrictMode | `references/multi-tab.md` | BroadcastChannel leader election (post-MVP) |
| §7 | `references/visibility-circuit.md` | Page Visibility delay + circuit breaker tuning |
| §7 + §9 | `references/visibility-circuit.md` | Tab visibility interaction with Activity |
| §8 | `references/sync-external-store.md` | useSyncExternalStore store, AbortSignal bridge, perf tiers |
| — | [React Activity](https://react.dev/reference/react/Activity) | Tab state preservation (display:none) |
| — | [Dev Tools Perf](https://react.dev/learn/react-developer-tools) | Performance Tracks profiling |

---

## 16. TanStack Query Integration

> Detalle completo de patrones y snippets → `references/tanstack-query-integration.md`.

**División de responsabilidades:**
- `useReducer` (gameReducer en WebSocketProvider) → estado **efímero de UI**: `queuePosition`, `activeDuelId`, `connectionState`.
- TanStack Query cache → estado **server-side**: `balance`, `duel history`, `player profile`. Los mensajes WS actúan como señales de invalidación.

**Tabla de decisión por tipo de mensaje:**

| Tipo de mensaje WS | Estrategia TanStack Query |
|--------------------|--------------------------|
| `balance.update` | `queryClient.invalidateQueries({ queryKey: ['balance', address] })` |
| `duel_resolved` | `queryClient.invalidateQueries({ queryKey: ['duel', duelId] })` |
| `duel_matched` | `queryClient.setQueryData(['duel', duelId], matchData)` — no esperar refetch |
| `queue.position` | `useReducer` — efímero, no cachear |
| `auth_ok` | `queryClient.invalidateQueries({ queryKey: ['player', address] })` — perfil fresco |
| `error` con `code: 'INSUFFICIENT_BALANCE'` | `queryClient.invalidateQueries({ queryKey: ['balance', address] })` |

**Patrón en `handleMessage` del WebSocketProvider:**

```typescript
import { useQueryClient } from "@tanstack/react-query";

// En WebSocketProvider:
const queryClient = useQueryClient();

const handleMessage = useCallback((msg: ServerMessage) => {
  // 1. Estado efímero → reducer
  dispatch({ type: "WS_MESSAGE", payload: msg });

  // 2. Estado server-side → TanStack Query
  if (msg.type === "duel_resolved") {
    queryClient.invalidateQueries({ queryKey: ["duel", msg.duelId] });
    queryClient.invalidateQueries({ queryKey: ["balance", address] });
  }
  if (msg.type === "duel_matched") {
    queryClient.setQueryData(["duel", msg.duelId], {
      id: msg.duelId,
      opponent: msg.opponent,
      status: "active",
    });
  }
  if (msg.type === "auth_ok") {
    queryClient.invalidateQueries({ queryKey: ["player", address] });
  }
}, [queryClient, address]);
```

**Backpressure:** Si el server envía múltiples `balance.update` en ráfaga (ej: resolución de varios duelos), no llamar `invalidateQueries` N veces. TanStack Query deduplicará refetches activos — `cancelRefetch: true` (por defecto) garantiza que la última invalidación gana. Para ráfagas >10/s, throttlear en userland con un ref de debounce. TanStack Query 5.101.4+ optimiza `partialMatchKey` para arrays (#11084) — las invalidaciones con queryKey array (p.ej. `['balance', address]`) son más eficientes. Mantener queryKey exacto (no prefix match innecesario) para minimizar comparaciones de key.

**Sister skills (load when topic-active):** `ws-protocol` (server side, sub-protocol versioning), `frontend-web3` (Wagmi/Tanto), `siwe-authentication` (nonce lifecycle), `data-validation-patterns` (Zod 4 inbound), `message-protocol-design` (envelope, `tc` trace field), `idempotency-patterns` (correlationId scope), `resilience-patterns` (jitter formula, circuit math, AbortController patterns), `money-decimal-handling` (BigInt JSON serialization), `tanstack-query` (cache strategies, optimistic updates detalle).

**Local references (lazy):** `references/visibility-circuit.md`, `references/sync-external-store.md`, `references/multi-tab.md`, `references/tanstack-query-integration.md`.

**External:** `packages/shared/src/ws-messages.ts` (authoritative types), `docs/SPEC.md §6` (backend WS spec), [React useEffectEvent](https://react.dev/reference/react/useEffectEvent), [React useSyncExternalStore](https://react.dev/reference/react/useSyncExternalStore) (19.2 tearing-safe in transitions), [Page Visibility API](https://developer.mozilla.org/en-US/docs/Web/API/Page_Visibility_API), [AbortSignal.any()](https://developer.mozilla.org/en-US/docs/Web/API/AbortSignal/any_static), [zod v4.5.0 release](https://github.com/colinhacks/zod/releases/tag/v4.5.0), [zod AOT compilation](https://zod.dev/compile), [eslint-plugin-react-hooks v6](https://react.dev/blog/2025/10/01/react-19-2).
