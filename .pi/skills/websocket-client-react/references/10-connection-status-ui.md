# websocket-client-react — material de referencia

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
| Tab switch cierra WS (conditional render) | El socket debe vivir en `WebSocketProvider`, **nunca dentro** de un `Activity`: al ocultarse, Activity destruye los Effects del subárbol y el hook cierra el WS ([react.dev/Activity](https://react.dev/reference/react/Activity)). `Activity` sí preserva DOM y state de UI — ver §9 de SKILL.md |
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

**External:** `packages/shared/src/ws-messages.ts` (authoritative types), `docs/product/SPEC.md §6` (backend WS spec), [React useEffectEvent](https://react.dev/reference/react/useEffectEvent), [React useSyncExternalStore](https://react.dev/reference/react/useSyncExternalStore) (19.2 tearing-safe in transitions), [Page Visibility API](https://developer.mozilla.org/en-US/docs/Web/API/Page_Visibility_API), [AbortSignal.any()](https://developer.mozilla.org/en-US/docs/Web/API/AbortSignal/any_static), [zod v4.5.0 release](https://github.com/colinhacks/zod/releases/tag/v4.5.0), [zod AOT compilation](https://zod.dev/compile), [eslint-plugin-react-hooks v6](https://react.dev/blog/2025/10/01/react-19-2).
