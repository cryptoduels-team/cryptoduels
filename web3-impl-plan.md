# Plan de Implementación — NOT_IMPL Web3

> Generado: 2026-06-25 | 16 items | 5 batches | 0 violaciones

## Resumen de batches

| Batch | Items | Archivos | Complejidad | Dependencias |
|-------|-------|----------|-------------|--------------|
| 1. Worker Auth Hardening | 3 | 2 (worker) | MODERADO | Ninguna |
| 2. WebSocket Resilience | 5 | 1 (useWebSocket.ts) | MODERADO | Ninguna |
| 3. RNS Display | 5 | ~5 (web) | SUSTANCIAL | Batch 2 parcial |
| 4. Game Result + RPC | 3 | ~3 (web) | MODERADO | Batch 2 |
| 5. SSR Hydration | 1 | 1 (web) | TRIVIAL | Batch 2 |

---

## Batch 1 — Worker Auth Hardening

**Objetivo**: Hardening del flujo SIWE en el worker (nonce anti-replay + JWT con jose).

### 1.1 Nonce management completo
- **Archivo**: `apps/worker/src/auth/siwe.ts`
- **Qué**: Implementar Redis GETDEL para consumo de nonce (anti-replay). TTL 300s.
- **Cómo**:
  1. Generar nonce con `siwe.generateNonce()` al inicio del flujo
  2. Almacenar en Redis: `SET siwe:nonce:{address} {nonce} EX 300`
  3. Al verificar: `GETDEL siwe:nonce:{address}` — si es null, nonce ya usado → rechazar
  4. Verificar dominio, URI, chainId, issuedAt, expirationTime
- **Test**: test que verifique que un nonce replay es rechazado

### 1.2 JWT con `jose` (no `jsonwebtoken`)
- **Archivo**: `apps/worker/src/auth/siwe.ts` (o nuevo `apps/worker/src/auth/jwt.ts`)
- **Qué**: Verificar que el worker use `jose` (Edge-compatible) y no `jsonwebtoken` (Node-only).
- **Cómo**:
  1. Si ya usa `jose` → documentar como OK
  2. Si usa `jsonwebtoken` → migrar a `jose` (import `SignJWT`, `jwtVerify`)
  3. Si no hay JWT aún → implementar sesión JWT firmada con `jose`
- **Test**: test de firma + verificación de JWT

### 1.3 DRIFT: Verificar si `siwe` npm es necesario
- **Archivo**: `apps/worker/package.json`
- **Qué**: El worker tiene `siwe` npm (3.0.0) además de `viem/siwe`. Verificar si se puede eliminar.
- **Cómo**:
  1. `grep -r "from 'siwe'" apps/worker/src/` — ¿quién lo importa?
  2. Si solo es para tipos → reemplazar con tipos de `viem/siwe`
  3. Si se usa funcionalidad → documentar por qué `viem/siwe` no es suficiente
- **Resultado esperado**: Eliminar `siwe` npm o documentar por qué es necesario

---

## Batch 2 — WebSocket Resilience

**Objetivo**: Mejorar `useWebSocket.ts` con patrones avanzados de React 19 + resilience.

**Archivo principal**: `apps/web/src/ws/hooks/useWebSocket.ts` (389 líneas actuales)

### 2.1 useEffectEvent para onMessage
- **Qué**: Estabilizar el handler `onMessage` sin causar teardown/reconnect en cada render.
- **Cómo**: Usar `useEffectEvent` (React 19.2) para capturar `onMessage` estable.
  ```tsx
  const onMessageEvent = useEffectEvent((msg: WebSocketMessage) => { ... })
  ```
- **Impacto**: Reduce reconnects innecesarios por cambio de referencia.

### 2.2 AbortController / AbortSignal bridge pattern
- **Qué**: Cleanup por conexión — abortar operaciones pendientes al reconectar.
- **Cómo**:
  1. Crear `AbortController` por cada conexión WS
  2. Pasar `signal` a operaciones async (fetch, subscribe)
  3. Al cerrar/conectar: `controller.abort()` + nuevo controller
- **Impacto**: Previene memory leaks y operaciones stale.

### 2.3 useSyncExternalStore para subscriptions
- **Qué**: Subscriptions per-selector con tearing-safe en React 19.
- **Cómo**: Wrap del state del WS en `useSyncExternalStore` para que cada componente solo se re-renderice cuando cambia su selector.
  ```tsx
  const state = useSyncExternalStore(subscribe, getSnapshot)
  ```
- **Impacto**: Performance en componentes que solo necesitan un subset del state WS.

### 2.4 Page Visibility API integration
- **Qué**: Delay de reconnect cuando el tab está oculto.
- **Cómo**:
  1. Escuchar `document.visibilitychange`
  2. Si tab oculto → pausar reconnect (backoff extendido)
  3. Si tab visible → reconnect inmediato
- **Impacto**: Reduce reconexiones inútiles cuando el usuario no está viendo la página.

### 2.5 Circuit breaker para extended outages
- **Qué**: Más allá de backoff simple — circuit breaker que abre después de N fallos consecutivos.
- **Cómo**:
  1. Contar fallos consecutivos
  2. Después de 5 fallos → abrir circuito (no intentar reconectar)
  3. Cada 30s → intento half-open (1 intento)
  4. Si éxito → cerrar circuito
- **Impacto**: Evita spam de reconexiones contra un server caído.

---

## Batch 3 — RNS Display

**Objetivo**: Integrar Ronin Name Service para mostrar `.ron` en lobby y duel screens.

**Skills relevantes**: `rns-integration` (0% → 100%), `frontend-web3`
**Engram**: #1438 (refresh skill), #1912 (tanto-widget 0.0.4 tiene hooks RNS)

### 3.1 useRnsName hook
- **Archivo**: Nuevo `apps/web/src/wallet/hooks/useRnsName.ts` (o usar de `@sky-mavis/tanto-widget`)
- **Qué**: Reverse resolution — address → `.ron` name.
- **Cómo**:
  1. Importar `useRnsName` de `@sky-mavis/tanto-widget`
  2. Fallback: si falla, mostrar address truncada (`0xdef...123`)
  3. `staleTime: 24h` (NO Infinity — nombres expiran después de 90 días de grace)
- **Test**: test con address mocking, test de fallback

### 3.2 useRnsAddress hook
- **Archivo**: Mismo hook o `apps/web/src/wallet/hooks/useRnsAddress.ts`
- **Qué**: Forward resolution — `.ron` name → address.
- **Cómo**: Importar de `@sky-mavis/tanto-widget`, fallback a null si no existe.
- **Test**: test de resolución exitosa + fallback

### 3.3 Fallback graceful
- **Qué**: Si RNS falla (red lenta, nombre expirado), mostrar address truncada.
- **Cómo**: Wrapper que catch el error y retorna `{ name: null, isLoading: false }`.
- **Patrón**: Ya documentado en skill rns-integration.

### 3.4 Batch resolution via useReadContracts
- **Archivo**: `apps/web/src/lobby/components/PlayerList.tsx` (o donde se muestre lista de jugadores)
- **Qué**: Resolver múltiples addresses de una vez para listas.
- **Cómo**:
  1. `useReadContracts` con calls al Public Resolver
  2. `namehash("{address}.addr.reverse")` para cada address
  3. Verificar Wagmi bug #4856 (puede serializar en vez de multicall)
- **Test**: test con 3+ addresses mockeadas

### 3.5 Display de .ron en lobby y duel screens
- **Archivos**: `apps/web/src/lobby/`, `apps/web/src/duels/`
- **Qué**: Reemplazar addresses truncadas por nombres `.ron`.
- **Cómo**:
  1. Lobby: `PlayerName` component con `useRnsName`
  2. Duel screen: `"alice.ron vs 0xdef...123"`
  3. NUNCA usar `.ron` como identidad estable (son NFTs transferibles) — solo display
- **Test**: visual test de lobby + duel screen

---

## Batch 4 — Game Result + RPC

**Objetivo**: Verificación on-chain de resultados + configuración RPC para Waypoint.

### 4.1 useWatchContractEvent para DuelResolved
- **Archivo**: `apps/web/src/games/hooks/useDuelResultVerification.ts` (o donde se verifiquen resultados)
- **Qué**: Escuchar eventos `DuelResolved` en tiempo real via Wagmi v2.
- **Cómo**:
  1. `useWatchContractEvent` con address del GameResolver
  2. Evento `DuelResolved(uint256 indexed duelId, address indexed winner, uint256 seed)`
  3. Cross-validar contra notificación WS (verificar que coincidan)
- **Test**: test de evento mock, test de mismatch WS vs chain

### 4.2 Configuración RPC de terceros
- **Archivo**: `apps/web/src/lib/wagmi.ts` (o config de Waypoint)
- **Qué**: Configurar RPC explícito (Alchemy/Chainstack/dRPC) post Skynet sunset.
- **Cómo**:
  1. Verificar que `transports` en wagmi config use RPC de terceros
  2. Documentar URLs en `.env.example`
- **Test**: test de que el transport apunta a la URL correcta

### 4.3 Gas Sponsoring para usuarios Waypoint
- **Archivo**: Config de Waypoint en `apps/web/src/lib/wagmi.ts`
- **Qué**: Asegurar que Gas Sponsoring esté habilitado para usuarios keyless.
- **Cómo**:
  1. Verificar `gasSponsoring: true` en `keylessWalletConfig`
  2. Monitorear saldo del payer wallet (gotcha: < 0.02 RON → cae a Global)
- **Test**: test de config

---

## Batch 5 — SSR Hydration

**Objetivo**: Hydratar providers WebSocket con estado del server.

### 5.1 cookieToInitialState para SSR hydration
- **Archivo**: `apps/web/src/ws/providers/WebSocketProvider.tsx` (o donde se inicialice el provider)
- **Qué**: Usar `cookieToInitialState` para pasar estado del server al client.
- **Cómo**:
  1. En server component: serializar estado WS a cookie
  2. En client: `cookieToInitialState(cookie, key)` para hidratar
  3. Evitar hydration mismatch
- **Test**: test de que el estado se hidrata correctamente

---

## Orden de ejecución recomendado

```
Batch 1 (Worker Auth) ─┐
                       ├─→ Batch 3 (RNS) ─→ Batch 4 (Game Result)
Batch 2 (WS) ─────────┤
                       └─→ Batch 5 (SSR)
```

- **Batch 1 y 2**: Paralelizables (worker vs frontend, sin dependency)
- **Batch 3**: Depende de Batch 2 (usa patrones WS mejorados)
- **Batch 4**: Depende de Batch 2 (usa AbortController)
- **Batch 5**: Depende de Batch 2 (usa useSyncExternalStore)

---

## Estimación de esfuerzo

| Batch | Items | Archivos | Días est. |
|-------|-------|----------|-----------|
| 1. Worker Auth | 3 | 2 | 1-2 |
| 2. WS Resilience | 5 | 1 | 2-3 |
| 3. RNS Display | 5 | ~5 | 2-3 |
| 4. Game Result + RPC | 3 | ~3 | 1-2 |
| 5. SSR Hydration | 1 | 1 | 0.5 |
| **Total** | **16** | **~12** | **7-11** |

---

## Fuentes consultadas

- Engram #1438: RNS skill refresh post-L2 (tanto-widget hooks, batch resolution, staleTime)
- Engram #1912: tanto-widget 0.0.4 features (useRnsName, useRnsAddress, Gas Sponsoring gotcha)
- Skills: websocket-client-react, rns-integration, siwe-authentication, ronin-waypoint-integration, game-result-verification
