---
name: websocket-client-react
description: React WebSocket client hook for CryptoDuels — useWebSocket with auto-reconnect (exponential backoff + additive jitter via crypto.getRandomValues), SIWE authentication flow (auth:siwe/auth:success/auth:error protocol), typed discriminated-union messages from @cryptoduels/shared, connection state machine (connecting|authenticating|connected|reconnecting|disconnected), message queue for offline state (ws-message-queue.ts pure module), auto-ACK on correlationId, wallet-aware reconnect, connectorClient identity-change resilience (engram #1696), WebSocketProvider context with subscribe() ref-Set pattern, SSR safety, StrictMode double-mount handling, useSyncExternalStore for tearing-safe per-selector subscriptions (React 19), AbortSignal bridge pattern (future), Page Visibility API integration (future), circuit breaker for extended outages (future), multi-tab coordination via BroadcastChannel (post-MVP).
trigger: "cuando trabajes con WebSocket client React, useWebSocket hook, reconexión automática, autenticación SIWE desde frontend, o mensajes tipados WS"
scope: frontend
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

> Verificado: 2026-05-29 — **React 19.2.4** (parche de seguridad obligatorio: CVE-2025-55182 RCE en RSC, afecta 19.0–19.2.3; si usas Next.js 16 actualiza `react-server-dom-webpack` a ≥19.2.4). `useEffectEvent` estable en React 19.2 — promovido a patrón recomendado para el handler `onMessage` (elimina `onMessage` de los deps de `connect`, evita reconexiones fantasma por re-renders del parent). `<Activity>` (React 19.2) — nueva interacción: si `WebSocketProvider` queda dentro de un `<Activity mode="hidden">`, sus effects se pausan y el WS cierra; mover el Provider fuera del `<Activity>`. React Compiler 1.0 estable (Oct 2025), useSyncExternalStore canónico para subs externas, AbortSignal bridge sin soporte nativo en WS API estándar (sigue siendo puente manual), WebSocketStream sigue siendo Chrome-only y no estándar (no usar). **Worker scope**: este WS apunta al worker en Railway (process.env.NEXT_PUBLIC_WS_URL), NO a un RPC blockchain. **Skill sincronizada** con el hook de producción.

## Context Economy

> **Lazy-load rule**: Load this skill when the task involves the React WebSocket client side (hook, provider, reconnect, SIWE from browser). For the server-side counterpart and SIWE verification, load `ws-protocol` instead. Do not load both unless working on both sides simultaneously.
>
> **References (lazy)** — load only when the topic is the active concern:
> - `references/visibility-circuit.md` → tuning Page Visibility delay or circuit breaker cooldown
> - `references/sync-external-store.md` → migrating to useSyncExternalStore, AbortSignal bridge, perf tiers by message rate
> - `references/multi-tab.md` → BroadcastChannel leader election (post-MVP)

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
// packages/shared/src/types/message.ts  (fuente canónica)
// Tipos reales en producción — ver @cryptoduels/shared/src/types/message

// Dirección del flujo auth (cliente → servidor):
//   nonce (server) → auth:siwe (client) → auth:success / auth:error (server)
//
// Mensajes cliente relevantes (extracto):
//   { type: "auth:siwe"; payload: { message: string; signature: `0x${string}` } }
//   { type: "ack"; correlationId: string }      // auto-enviado por el hook
//   { type: "ping" }
//
// Mensajes servidor relevantes (extracto):
//   { type: "nonce"; nonce: string }             // primer mensaje tras conectar
//   { type: "auth:success"; correlationId?: string }
//   { type: "auth:error"; payload: { code: string; message: string } }
//   { type: "match:found"; duelId: string; opponent: `0x${string}`; correlationId?: string }
//   { type: "duel:resolved"; duelId: string; winner: `0x${string}`; ... }
//   { type: "chess:game_start"; correlationId: string; payload: ... }
//   { type: "error"; payload: { code: ErrorCode; message: string }; correlationId?: string }

// Mensajes con correlationId → el hook envía ACK automáticamente.
// BigInt JSON serialization → ver skill `money-decimal-handling` (bigIntReplacer / bigIntReviver)
```

> Inbound validation → FOLLOW-UP P5+: migrar a Zod discriminated-union parse en el boundary. Por ahora el hook hace narrowing manual (`parsed as ServerMessage`). Ver `data-validation-patterns` para el patrón.

---

## 3. useWebSocket Hook — API and rationale

> **Full implementation** (≈220 lines, copy-pasteable + test checklist) → `references/use-websocket-impl.md`. Read it when you actually implement or modify the hook. This section is the API surface and the design decisions that drive it.

**API surface (producción):**

```typescript
interface UseWebSocketOptions {
  url: string;
  maxAttempts?: number;     // default: 10 — intentos antes de stop
  maxQueueSize?: number;    // default: 50 — buffer offline
  messageTtlMs?: number;    // default: 30_000 — TTL de mensajes en cola
  onMessage?: (msg: ServerMessage) => void;
}

function useWebSocket(opts: UseWebSocketOptions): {
  state: WsConnectionState;
  send: (msg: ClientMessage) => void;  // encola si no está OPEN
  disconnect: () => void;              // cierre manual (e.g. wallet lock)
};

// Parámetros futuros (no en producción aún):
//   circuitOpenMs?: number;      // cooldown tras maxAttempts
//   visibilityDelayMs?: number;  // delay antes de cerrar al ocultar tab
//   enabled?: boolean;           // gate para multi-tab leader
```

**Lifecycle skeleton (production):**

```typescript
// connect(): runs on wallet connect + each reconnect
// 1. Guard: isBrowser && isConnected && address && connectorClient && mountedRef  → return early
// 2. Guard: wsRef.current?.readyState === OPEN → return early (no double-connect)
// 3. new WebSocket(url) + bind onmessage/onclose/onerror
// 4. onmessage flow:
//    nonce / {nonce} → setState("authenticating"), build SiweMessage (expirationTime: +5min),
//                      signMessageAsync → send { type: "auth:siwe", payload: {message, signature} }
//                      on sign failure → authFailuresRef++, ws.close(4001, "auth_failed")
//    auth:success     → attemptsRef=0, authFailuresRef=0, flushQueue, onMessage(msg)
//    auth:error       → authFailuresRef = MAX_AUTH_FAILURES, close(4001, "auth_rejected"), setState("disconnected")
//    message with correlationId → ws.send({ type: "ack", correlationId })  (auto-ACK)
//    other → onMessage(msg)
// 5. onclose handler — discriminar por código:
//    {4002, 4003, 4008} → setState("disconnected"), NO reconectar (no-retry set)
//    4001 && authFailuresRef >= MAX_AUTH_FAILURES → log ws:auth_exhausted, setState("disconnected")
//    4001 && bajo límite → fall-through a reconnect (nuevo handshake con SIWE fresco)
//    attempts >= maxAttempts → setState("disconnected"), stop
//    else → attemptsRef++, backoffDelay(attempts), setTimeout(connectRef.current, delay)
// 6. onerror → wsLog('ws:transport_error'), ws.close()
```

**Four design callouts** (cada uno responde un bug real que ocurriría sin él):

1. **`connectRef` wrapping in `useEffect`** — El ref del callback se actualiza en un `useEffect` (sin deps), no durante render. Bajo StrictMode double-mount, una mutación en render se ejecuta dos veces y puede dejar el ref apuntando a la instancia incorrecta.
2. **`mountedRef` guard** — Defiende contra el flujo async de SIWE (signing) y los `setTimeout` del backoff que completan después del unmount.
3. **Two-effect split (engram #1696)** — Ver §6 "Two-useEffect split". Es el gotcha más importante y tiene regresión propia.
4. **`connectorClient` guard en `connect()`** — wagmi reporta `isConnected: true` antes de que el provider esté listo. Sin este guard, `signMessageAsync` lanza inmediatamente y el popup de wallet nunca aparece.

> **React Compiler 1.0 (estable desde Oct 2025)**: activo en CryptoDuels. NO añadir `useMemo`/`useCallback` manualmente en los handlers de WS — el Compiler los optimiza. Excepciones: `send` y `flushQueue` se mantienen con `useCallback` explícito porque cruzan el boundary de `WebSocketProvider` y el Compiler no garantiza estabilidad referencial a través de consumers de contexto en cualquier path de render.

> **`useEffectEvent` para `onMessage` (React 19.2 estable — PATRÓN RECOMENDADO):** Elimina `onMessage` de los deps de `connect`, evitando reconexiones cada vez que el parent re-renderiza con un nuevo `handleMessage`. La producción actual tolera esto gracias al Compiler, pero `useEffectEvent` es la solución explícita y compiler-independiente:
> ```typescript
> const onMessageEvent = useEffectEvent((msg: ServerMessage) => { onMessage?.(msg); });
> // En connect(): reemplazar onMessage?.(serverMsg) → onMessageEvent(serverMsg)
> // Quitar onMessage de los deps de useCallback(connect, [...])
> ```
> No pasar `onMessageEvent` como prop — solo llamarlo dentro del mismo hook. Ver `references/use-websocket-impl.md §Future Enhancements`.

---

## 4. WebSocketProvider

El Provider real (`apps/web/src/ws/WebSocketProvider.tsx`) es más rico que la plantilla básica:

```typescript
// Estructura real (simplificada para legibilidad):
"use client";
const WsContext = createContext<WsContextValue | null>(null);

export function WebSocketProvider({ children }) {
  const queryClient = useQueryClient();
  const [gameState, dispatch] = useReducer(gameReducer, INITIAL_GAME_STATE);

  // Ref-Set de listeners — suscriptores por componente (sin re-render en add/remove)
  const listenersRef = useRef(new Set<WsMessageListener>());

  const subscribe = useCallback((listener) => {
    listenersRef.current.add(listener);
    return () => listenersRef.current.delete(listener);
  }, []);

  const handleMessage = useCallback((msg: ServerMessage) => {
    dispatch({ type: "WS_MESSAGE", payload: msg });                  // estado efímero
    for (const l of listenersRef.current) l(msg);                    // subscribers de juego
    // TanStack Query sync en eventos críticos:
    if (msg.type === "duel:resolved") {
      queryClient.invalidateQueries({ predicate: matchesVaultBalances });
      queryClient.invalidateQueries({ queryKey: queryKeys.duels.all });
    }
    if (msg.type === "match:found") {
      queryClient.invalidateQueries({ queryKey: queryKeys.duels.all });
    }
  }, [queryClient]);

  const { state, send, disconnect } = useWebSocket({ url: wsUrl, onMessage: handleMessage });

  return <WsContext.Provider value={{ state, send, disconnect, subscribe, ...gameState }}>
    {children}
  </WsContext.Provider>;
}

// Acceso al contexto — usa React 19 `use()` en lugar de useContext
export function useWsContext(): WsContextValue {
  const ctx = use(WsContext);
  if (!ctx) throw new Error("useWsContext must be used inside WebSocketProvider");
  return ctx;
}
```

**Patrones clave del Provider real:**
- `subscribe(listener)` via ref-Set — para componentes de juego (chess, etc.) que necesitan mensajes domain-specific sin contaminar el reducer global. Es la alternativa MVP a `useSyncExternalStore`.
- `use(WsContext)` — React 19 hook que funciona en condicionales; funcionalmente igual a `useContext` para lectura simple.
- Invalidación TanStack Query via predicate de Wagmi para balances del vault (la key interna de `readContract` no se puede construir externamente → usar predicate).
- `gameReducer` vive en `apps/web/src/ws/state/game-reducer.ts` — separado del Provider.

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

## 6. SSR Safety, StrictMode & Two-useEffect Split

WebSocket is browser-only → mark file `"use client"`. SSR guard: `const isBrowser = typeof window !== 'undefined'`.

**StrictMode double-mount** — manejado por `mountedRef.current` guard en el async callback de SIWE y en `onclose`.

**Two-useEffect split (engram #1696 — no colapsar esto en un solo efecto):**

```typescript
// Effect 1: Reactive — responde a cambios de wallet
useEffect(() => {
  mountedRef.current = true;
  if (isConnected && address && connectorClient) {
    attemptsRef.current = 0;
    connectRef.current();
  } else if (!isConnected || !address) {
    wsRef.current?.close(1000, 'wallet_disconnected');
    setState('disconnected');
  }
}, [isConnected, address, connectorClient]);   // ← NO cleanup que cierre WS

// Effect 2: Unmount-only — cierra WS solo cuando el Provider se destruye
useEffect(() => {
  return () => {
    mountedRef.current = false;
    if (timerRef.current) clearTimeout(timerRef.current);
    wsRef.current?.close(1000, 'unmount');
  };
}, []);  // ← empty deps
```

**Por qué:** wagmi v2's `useConnectorClient` usa TanStack Query internamente y NO garantiza estabilidad referencial del objeto `data` entre re-renders. Durante la navegación de Next.js (`/lobby → /matchmaking`), la identidad del objeto cambia aunque la wallet/cuenta no haya cambiado. Un cleanup en el Effect 1 cerraría el WS en cada navegación, forzando un nuevo handshake SIWE (5-10s), superando el budget de spec 03 (15s).

Regresión documentada en `useWebSocket.test.ts`: *"survives connectorClient identity change without closing the WS"*.

---

## 7. Page Visibility + Circuit Breaker (future enhancement)

**Estado en producción:** el hook actual para de intentar tras `maxAttempts` fallos y queda en `disconnected`. No hay circuit breaker con cooldown ni `visibilitychange` handler.

**Enhancement pendiente:** circuito OPEN → cooldown `circuitOpenMs` → un retry (HALF-OPEN). Tab-hidden detection: delay `visibilityDelayMs` antes de cerrar para no romper conexión en cambios de tab breves.

Patrones, defaults, interaction matrix, mobile considerations → `references/visibility-circuit.md`.

---

## 8. useSyncExternalStore + AbortSignal (summary)

Para suscripciones per-componente sin tearing en Concurrent Mode (React 19), y para composición de lifecycle con `AbortSignal.any()`:

- **AbortSignal**: `WebSocket` estándar NO acepta signal nativo (el spec de 2026 tampoco lo añade — `WebSocketStream` lo soporta pero es no-estándar y un solo engine). El bridge manual (`signal.addEventListener('abort', () => ws.close())`) sigue siendo el patrón correcto. **No está en el hook de producción** — es un enhancement futuro.
- MVP actual usa `subscribe(listener)` ref-Set en el Provider (ver §4) — alternativa práctica a `useSyncExternalStore` para juegos que necesitan mensajes domain-specific.
- Para subs per-selector que no re-rendericen en cada mensaje → `useSyncExternalStore` con module-scope store.
- Performance tiers: `<1/s` usa `useState` (default actual), `1–50/s` migrar a useSyncExternalStore, `>50/s` ref buffer + 100ms flush.
- Suspense + WS: WebSocket es una suscripción, NO un recurso → NO usar `use(wsPromise)`. Render condicional en `connectionState`.

Full pattern, store implementation, migration path → `references/sync-external-store.md`.

---

## 9. Connection Status UI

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

## 10. State Sync on Reconnect (future enhancement)

Producción actual: en cada reconexión se ejecuta un nuevo handshake SIWE completo. El servidor no tiene replay de mensajes perdidos — el cliente vuelve a re-fetchear estado via TanStack Query.

**Enhancement pendiente (P5+):** añadir `lastSeqRef` — trackear `seq` en cada mensaje entrante, enviarlo en el `auth` para que el servidor pueda hacer replay de eventos `seq > lastSeq`. Requiere buffer server-side (ver `ws-protocol`). Útil cuando el backlog puede ser largo (múltiples duelos activos, resoluciones en ráfaga).

---

## 11. Common Pitfalls

| Pitfall | Correct Pattern |
|---------|----------------|
| Creating WS in render or component body | Always inside `useEffect` with cleanup |
| Missing `mountedRef` guard on `onclose` | Guard prevents reconnect after unmount (StrictMode) |
| No jitter on backoff | `ws-backoff.ts`: `exp = min(1000*2^n, 30000)`, `delay = exp + random()*1000` via `crypto.getRandomValues` |
| `signMessageAsync` called without wallet | Gate entire connection on `isConnected && address && connectorClient` (3 guards) |
| Unlimited message queue | Cap at `maxQueueSize`, log `ws:queue_overflow`, drop new message |
| Stale messages flushed after long offline | `prepareFlush()` — particiona fresh/expired; log expired dropped |
| `JSON.stringify` on BigInt values | Use `bigIntReplacer` from shared |
| Multiple WebSocket instances | Context singleton via `WebSocketProvider` |
| Reconnecting when wallet locked/disconnected | Check `isConnected` in `onclose` before scheduling; `useEffect` cierra WS cuando wallet desconecta |
| `useWebSocket` in SSR component | Mark file `"use client"` — `WebSocket` is browser-only |
| **Auth failure → infinite reconnect loop** | `auth:error` → `authFailuresRef = MAX_AUTH_FAILURES`, close(4001); `onclose` con 4001 lo detecta y para. |
| **Close code set incorrecto** | No-retry codes en producción: `{4002, 4003, 4008}`. Code 4001 retries hasta `MAX_AUTH_FAILURES=3`. NO asumir "4001=stop, 4002=retry". |
| **Usar tipos de mensaje desactualizados** | El protocolo real usa `auth:siwe`, `auth:success`, `auth:error`, `match:found`, `duel:resolved`, `chess:game_start`. NO los tipos del README inicial (`auth`, `auth_ok`, `duel_matched`). |
| **Un solo useEffect para connect + unmount** | Engram #1696: siempre dos effects separados. Un cleanup en el effect reactivo cierra el WS en cada navegación Next.js. Ver §6. |
| `useSyncExternalStore` with inline subscribe | Module-scope subscribe + getSnapshot — inline = resub each render |
| `use(wsPromise)` to suspend on connect | WebSocket is a subscription, NOT a resource — use conditional render |
| Manual `useMemo`/`useCallback` for WS handlers | React Compiler 1.0 optimizes — leave handlers plain. Excepciones: `send` y `flushQueue` (cruzan context boundary) |
| Usar `react-use-websocket` en producción | No soporta re-auth diferenciada, message versioning, ni auto-ACK custom. Implementación custom requerida. |
| **`WebSocketProvider` dentro de `<Activity mode="hidden">`** | React 19.2: `<Activity>` pausa effects al ocultar. El WS se cierra → reconexión al volver. Mover `WebSocketProvider` fuera de cualquier `<Activity>` — debe estar al nivel del layout raíz. |
| **React 19.2.0–19.2.3 sin parchear** | CVE-2025-55182 (CVSS 10, RCE en RSC). Next.js 16 incluye `react-server-dom-webpack`. Actualizar a React ≥19.2.4 / `react-server-dom-webpack` ≥19.2.4 inmediatamente. No afecta al hook WS directamente, pero el runtime puede estar comprometido. |
| TanStack Query invalidation en cada mensaje | Solo invalidar en mensajes que cambian estado server-side (`duel:resolved`, `match:found`). Estado efímero de UI (`queuePosition`) → `useReducer`. Ver §15. |
| **Invalidar balances del vault por queryKey simple** | La key interna de wagmi `readContract` no es construible externamente → usar `predicate` que chequea `functionName === 'balances' && address === VAULT_ADDRESS`. |
| **Mensajes con `correlationId` sin ACK** | El hook envía ACK automáticamente para cada mensaje con `correlationId`. No duplicar en el `onMessage` handler del Provider. |

---

## 12. Layout in App Router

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

## 13. Multi-Tab Coordination

For users with multiple tabs open, only ONE tab should hold the WebSocket. Implementation via `BroadcastChannel` leader election + `enabled` flag on the hook → `references/multi-tab.md`.

**Status:** post-MVP. Single-tab assumption is acceptable for CryptoDuels MVP. Implement only when users report duplicate-session symptoms (duplicate match prompts, double heartbeats).

---

## 14. Reference Map

---

## 15. TanStack Query Integration

> Detalle completo de patrones y snippets → `references/tanstack-query-integration.md`.

**División de responsabilidades:**
- `useReducer` (gameReducer en WebSocketProvider) → estado **efímero de UI**: `queuePosition`, `activeDuelId`, `connectionState`.
- TanStack Query cache → estado **server-side**: `balance`, `duel history`, `player profile`. Los mensajes WS actúan como señales de invalidación.

**Tabla de decisión por tipo de mensaje (tipos reales):**

| Tipo de mensaje WS | Estrategia TanStack Query |
|--------------------|--------------------------|
| `duel:resolved` | `invalidateQueries` (predicate vault balances) + `queryKeys.duels.all` |
| `match:found` | `invalidateQueries({ queryKey: queryKeys.duels.all })` |
| `auth:success` | `useReducer` — estado de conexión, no cachear en TQ |
| `queue:position` / `queue:bot_offered` | `useReducer` — efímero, no cachear |
| `error` con `code: 'INSUFFICIENT_BALANCE'` | `invalidateQueries` (predicate vault balances) |
| `chess:game_start` / `chess:move_made` | domain subscriber via `subscribe()` en componente de juego |

**Patrón real en `handleMessage` del WebSocketProvider:**

```typescript
// Invalidar balances del vault — la key interna de wagmi `readContract`
// no es construible externamente → usar predicate.
if (msg.type === "duel:resolved") {
  queryClient.invalidateQueries({
    predicate: (query) => {
      const key = query.queryKey;
      if (!Array.isArray(key) || key.length < 2) return false;
      const params = key[1] as Record<string, unknown> | undefined;
      if (!params || typeof params !== 'object') return false;
      return params.functionName === 'balances' && params.address === VAULT_ADDRESS;
    },
  });
  queryClient.invalidateQueries({ queryKey: queryKeys.duels.all });
}
if (msg.type === "match:found") {
  queryClient.invalidateQueries({ queryKey: queryKeys.duels.all });
}
// Estado efímero (queuePosition, activeDuelId, matchPhase) → gameReducer, no TQ.
```

**Backpressure:** TanStack Query v5 deduplica refetches activos por defecto (`cancelRefetch: true`). Para ráfagas >10/s, throttlear en userland con un ref de debounce.

**Sister skills (load when topic-active):** `ws-protocol` (server side, sub-protocol versioning), `frontend-web3` (Wagmi/Tanto), `siwe-authentication` (nonce lifecycle), `data-validation-patterns` (Zod 4 inbound), `message-protocol-design` (envelope, `tc` trace field), `idempotency-patterns` (correlationId scope), `resilience-patterns` (jitter formula, circuit math, AbortController patterns), `money-decimal-handling` (BigInt JSON serialization), `tanstack-query` (cache strategies, optimistic updates detalle).

**Local references (lazy):** `references/visibility-circuit.md`, `references/sync-external-store.md`, `references/multi-tab.md`, `references/tanstack-query-integration.md`.

---

## 16. React 19.2 `<Activity>` + WebSocket

`<Activity>` es el nuevo primitivo de React 19.2 para UI en background — preserva estado pero pausa effects al ocultarse. Esto impacta directamente a `WebSocketProvider`.

**Comportamiento cuando `WebSocketProvider` está dentro de `<Activity mode="hidden">`:** React pausa los effects del subtree → WS cierra → reconexión + handshake SIWE (~5s) al volver. **Regla:** `WebSocketProvider` DEBE estar en `app/layout.tsx`, fuera de cualquier `<Activity>`. Los componentes de juego con `useWsContext()` dentro de un `<Activity>` sí son seguros — el contexto sigue disponible.

```tsx
// ✅ Provider fuera de <Activity>
<WebSocketProvider>
  <Activity mode={activeTab === "lobby" ? "visible" : "hidden"}><LobbyTab /></Activity>
  <Activity mode={activeTab === "game" ? "visible" : "hidden"}><GameTab /></Activity>
</WebSocketProvider>

// ❌ Provider dentro de <Activity> → WS se cierra al ocultar
<Activity mode={...}><WebSocketProvider>...</WebSocketProvider></Activity>
```

---

**External:** `@cryptoduels/shared/src/types/message.ts` (authoritative types), `docs/SPEC.md §6` (backend WS spec), [React useEffectEvent (stable 19.2)](https://react.dev/reference/react/useEffectEvent), [React Activity component](https://react.dev/reference/react/Activity), [React useSyncExternalStore](https://react.dev/reference/react/useSyncExternalStore), [React Compiler 1.0](https://react.dev/blog/2025/10/07/react-compiler-1), [CVE-2025-55182 React RSC vulnerability](https://react.dev/blog/2025/12/03/critical-security-vulnerability-in-react-server-components), [MDN WebSocket API](https://developer.mozilla.org/en-US/docs/Web/API/WebSocket), [AbortSignal.any()](https://developer.mozilla.org/en-US/docs/Web/API/AbortSignal/any_static), [TanStack Query invalidateQueries](https://tanstack.com/query/v5/docs/reference/QueryClient), [tkdodo: Using WebSockets with React Query](https://tkdodo.eu/blog/using-web-sockets-with-react-query).
