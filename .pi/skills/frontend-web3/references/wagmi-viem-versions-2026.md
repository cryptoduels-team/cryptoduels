# Wagmi v3 & Viem v2 — Versiones y Breaking Changes (2026)

> **Verificado 2026-11-24.** Referencia de versiones: un solo cuadro pin-vs-latest, los breaking que condicionan un bump y el plan de migración. Los renames de wagmi v3 con superficie real en `apps/web` y la tabla de connectors viven en [`17-wagmi-v3-migration-notes-do-not-upgra.md`](17-wagmi-v3-migration-notes-do-not-upgra.md) §17 — no se repiten aquí.
> **Ronin L2 hardfork completado** 12-may-2026 en block 55,577,490. `eth_getLogs` no puede cruzar ese bloque en queries históricas.

Cargar este fichero al planificar un bump de `wagmi`, `@wagmi/core`, `viem` o `@sky-mavis/tanto-*`, o al evaluar breaking changes.

## 1. Pin del repo vs latest vs bloqueo

| Paquete | Pin real (`apps/web`) | npm `latest` | Qué manda |
|---|---|---|---|
| `wagmi` | `^2` | **3.7.11** (2026-11-03); v2 latest **2.19.5** | tanto-widget 0.0.5 declara peer `wagmi: 2.x` **y** `viem: 2.x`: el bloqueo es de peer range, no de estabilidad de v3. v2 latest exige peer `viem: 2.x`. [fuente: npm v2.19.5](https://registry.npmjs.org/wagmi/2.19.5) |
| `viem` | **`2.57.16` exacto** | **2.58.4** (2026-11-21); dist-tag `next` = `3.0.0-next.15` | 2.58.4 es minor/patch sin breaking dentro de `2.x` (todos los cambios 2.57.16→2.58.4 son minor/patch) → bump seguro cuando toque. [fuente: viem releases](https://github.com/wevm/viem/releases), [fuente: dist-tags](https://registry.npmjs.org/-/package/viem/dist-tags) |
| `@sky-mavis/tanto-widget` | `^0.0.5` | **0.0.5** | 0.0.6 existe solo como release de GitHub (2026-02-06), **no publicado a npm**; `^0.0.5` resuelve a 0.0.5. [fuente: dist-tags npm](https://registry.npmjs.org/-/package/%40sky-mavis%2Ftanto-widget/dist-tags), [fuente: releases](https://github.com/skymavis/tanto-kit/releases) |
| `@sky-mavis/tanto-wagmi` | — | `0.0.11` (jun 2025) | Sin releases en 2026. |
| `@wagmi/connectors` | (vía wagmi) | `8.2.4` | Desde v3 cada connector es peer dep opcional (§17). Solo relevante al migrar. |
| `@tanstack/react-query` | `^5.107.1` | **5.108.0** | Ver §4. |

`@wagmi/core 3.4.8` (may 2026) restringe `getClient`: solo hidrata signing material para connectors locales, así que connectors remotos (Waypoint server-side) no recibirían el signer. No aplica con v2; condiciona la migración futura.

## 2. Wagmi v3 — estado

v3 **no** es inestable: es la línea vigente de npm; v2 pasó a **legacy** (`2.x.wagmi.sh/react`). `3.7.11` es patch-only (sube `@wagmi/core` 3.6.9 + `@wagmi/connectors` 8.2.4) y no añade breaking sobre los de 3.0. El pin `^2` es forzado por el peer de tanto-widget — **deuda conocida**, coste de migración en §8. Nota: `@wagmi/core` 3.6.9 declara peer `viem: 2.x`, así que migrar a v3 **no obliga a mover viem**. [fuente: @wagmi/core 3.6.9 en npm](https://registry.npmjs.org/@wagmi/core/3.6.9) Docs de v2: `https://2.x.wagmi.sh/react`.

Fixes de v3 que sí tocan patrones de este repo (y que no están en v2):

- `useWatchBlockNumber` / `useWatchBlocks` / `useWatchContractEvent` / `useWatchPendingTransactions`: arreglada la re-suscripción en cada render. Si en v2 aparecen loops de re-suscripción, es este bug — workaround: memoizar callbacks.
- `waitForTransactionReceipt` para txs reverted con fallback transports (#5190) y `getTransaction` con `index: 0` (#5197): en v2 puede quedarse pendiente o deshabilitar la query; ver §3 para los patches equivalentes de viem.
- Tempo Amount objects (#5188): balance/allowance devuelven `Amount` (`raw`, `decimals`, `symbol`), no bigint. Solo si se integra Tempo DeFi composability — hoy no.

## 3. Viem — breaking y fixes que condicionan el bump

**2.56.0 (2026-08-26): breaking scoped a `viem/tempo`** — `Abis.abis` → `Abis.all`, exports de `viem/tempo/zones` movidos, factories de red Zone → `Zone.from`, portal registries → `Addresses.zonePortal(id)`. Sin impacto: Tempo no se usa y las rutas de approval USDC / verificación `DuelResolved` no se tocan. [fuente: viem 2.56.0](https://github.com/wevm/viem/releases/tag/viem%402.56.0)

**2.57.0 — BREAKING, ya cubierto por el pin `2.57.16`.** Tres cambios que rompen código existente si se sube desde 2.56.x:
[fuente: viem migration guide](https://github.com/wevm/viem/blob/main/site/pages/docs/migration-guide.mdx)

1. **Entrypoints modulares REMOVED:** `viem/abi`, `viem/contract`, `viem/public`, `viem/wallet` → importar de `viem`. Regla `frontend-web3/no-removed-viem-entrypoints` lo vigila.
2. **`logIndex` y `transactionIndex`: `bigint` → `number`** en `Log` y `TransactionReceipt`. Comparar contra bigint literal o aritmética con sufijo `n` exige `BigInt()`; revisar salidas de `parseEventLogs`.
3. **`prepareRequest` → `prepareTransactionRequest`**, movido a `viem/actions`.

**Fixes ya dentro del pin `2.57.16`** (no requieren acción, sí justifican no bajar de ahí): base fee rounding (#4862, CRITICAL para Ronin), nonce expiring (#4967), `withRetry` hanging (#4949), EIP-1898 en `verifySiweMessage`, OP Stack `depositNonce`/`depositReceiptVersion` en receipts, batched multicall en un solo aggregate (#4865), Isthmus gas precision (#4290), y los patches 2.57.4–2.57.17.

Fixes posteriores al pin — entran con el próximo bump (`>= 2.57.17` o `2.58.4`):

- **2.57.12:** `waitForTransactionReceipt` acepta `replacement` y detecta tx droppeada/reemplazada antes del primer poll; `onReplaced` dispara también con confirmaciones > 1. `watchEvent` pasa `strict: true` al `getLogs` de fallback, evitando logs que no coinciden en RPCs sin filtros. Ambos tocan deposit/withdraw UX. [fuente: viem 2.57.12](https://github.com/wevm/viem/releases)
- **2.57.17:** `parseEventLogs` ya no dropea matches cuando el filtro en JS es `number` y el valor decodeado es bigint — afecta el patrón de verificación on-chain. [fuente: PR #5428](https://github.com/wevm/viem/releases)
- **2.57.18:** `iterateLogs` + `blockRange` en `getLogs` — paginación automática de bloques y división de páginas que el RPC rechace; automatiza el split del §6 contra el límite Ronin de 200 bloques por `getLogs`. [fuente: viem 2.57.18](https://github.com/wevm/viem/releases)
- **2.57.20:** `ox` 0.14.67 y fix de batched `http`/multicall: los requests ya no flushan antes de que expire `wait` tras un split por `batchSize`. [fuente: viem 2.57.20](https://github.com/wevm/viem/releases/tag/viem%402.57.20)

**2.58.0 (2026-11-17) — minor sin breaking.** Perf en ABI encode/decode (incl. `parseEventLogs`/`decodeEventLog`), event logs, RLP, hex/data utils, formatters, request batching, IPC, `multicall` y transaction preparation; `formatLog` más rápido; priority fee estimada en paralelo con la detección del tipo de tx. Caches de `withCache` y del network cache EIP-1559 de `prepareTransactionRequest` acotadas (crecían una entrada por cliente — fuga en sesiones largas de dashboard). **2.58.1–2.58.4: minor/patch sin breaking; latest = 2.58.4 (2026-11-21)** — próximo bump disponible. [fuente: viem 2.58.0](https://github.com/wevm/viem/releases/tag/viem%402.58.0), [fuente: viem releases](https://github.com/wevm/viem/releases)

**`viem 3.0.0-next.15`** (dist-tag `next`): major en desarrollo, no estable. wagmi v2 y tanto-widget fijan `viem: 2.x`, así que no toca el workspace hoy. Al estabilizar, la decisión de pin de wagmi podría depender también del rango viem que exija wagmi v3. [fuente: dist-tags](https://registry.npmjs.org/-/package/viem/dist-tags)

Habilitar multicall batching (reduce `eth_call` contra el límite de 100 req/s de Ronin):

```typescript
const client = createPublicClient({
  chain: ronin,
  transport: http(),
  batch: { multicall: { wait: 16 } }, // agrupa llamadas en 16ms
});
```

## 4. TanStack Query — métodos imperativos deprecados

`fetchQuery`, `fetchInfiniteQuery`, `prefetchQuery`, `prefetchInfiniteQuery` y `ensureQueryData` están DEPRECATED desde query-core 5.102.0 y se eliminan en el próximo major. El reemplazo **no es drop-in**: cambia el contrato.

| Deprecado | Reemplazo | Cambia el contrato |
|---|---|---|
| `fetchQuery` | `queryClient.query(options)` | Resuelve `Promise<TData>`; **rechaza** en error |
| `ensureQueryData` | `query({ ...options, staleTime: 'static' })` | Antes no rechazaba igual |
| `prefetchQuery` | `query(options).catch(noop)` | `query()` trae `retry: false` |
| `fetchInfiniteQuery` / `prefetchInfiniteQuery` | `queryClient.infiniteQuery(options)` / `…catch(noop)` | Mismo patrón |

- `query()` acepta `QueryObserverOptions` **menos** los campos de observer reactivo: `enabled`, `refetchInterval`, `refetchIntervalInBackground`, `refetchOnWindowFocus`, `refetchOnReconnect`, `refetchOnMount`, `retryOnMount`, `notifyOnChangeProps`, `throwOnError`, `suspense`, `placeholderData`.
- **`retry` desactivado por defecto**: un prefetch que antes reintentaba 3 veces falla a la primera. Bien para miles de prefetch concurrentes (sin tormenta de retries contra el RPC de Ronin), mal si contabas con el retry implícito.
- A 2026-11-17 no queda ningún `queryClient.fetchQuery`/`prefetchQuery`/`ensureQueryData` en `apps/web/src` (Wagmi gestiona sus propias queries). La regla `frontend-web3/no-deprecated-queryclient-methods` lo mantiene así.

[fuente: QueryClient API](https://tanstack.com/query/latest/docs/reference/QueryClient), [fuente: query-core CHANGELOG 5.102.0](https://github.com/TanStack/query/blob/main/packages/query-core/CHANGELOG.md)

## 5. tanto-widget 0.0.5 (única versión en npm)

Typo fix en `getDefaultConfig`, `waypoint` config opcional, chainId de Saigon `202601` corregido. Re-verificado 2026-09-01 y 2026-11-17: la lista de versiones de npm termina en 0.0.5 — no esperes resolución automática a 0.0.6.

## 6. Ronin L2 hardfork — impacto en `eth_getLogs`

Boundary mainnet: **55,577,490** (12-may-2026). Saigon: **45,528,550** (5-feb-2026). Si una query histórica cruza el boundary, partir en dos rangos:

```typescript
// WRONG — falla en nodos L2
const logs = await client.getLogs({ fromBlock: 50_000_000n, toBlock: 56_000_000n });

// CORRECT
const [l1Logs, l2Logs] = await Promise.all([
  client.getLogs({ fromBlock: 50_000_000n, toBlock: 55_577_490n }),
  client.getLogs({ fromBlock: 55_577_491n, toBlock: 56_000_000n }),
]);
```

En el frontend de CryptoDuels es raro necesitar logs históricos; relevante si se añade historial de duelos. Con viem `>= 2.57.18`, `iterateLogs` con `blockRange` pagina y divide automáticamente páginas que el RPC rechace; el split manual de arriba queda como patrón para el pin actual (`2.57.16`).

## 7. Skynet RPC sunset — transports externos

```typescript
import { createConfig, fallback, http } from "wagmi";
import { ronin, saigon } from "viem/chains"; // saigon = { id: 202601 }

export const wagmiConfig = createConfig({
  transports: {
    [ronin.id]: fallback([
      http(process.env.NEXT_PUBLIC_ALCHEMY_RONIN_URL!), // primary — Alchemy
      http("https://ronin.drpc.org"),                    // fallback — dRPC público
    ]),
    [saigon.id]: http(process.env.NEXT_PUBLIC_ALCHEMY_SAIGON_URL ?? "https://saigon-testnet.roninchain.com/rpc"),
  },
});
```

Free tiers (2026): Alchemy 300M CU/mes, Chainstack 3M req/mes, dRPC público rate-limited.

## 8. Plan de migración

1. **Hecho:** pin `viem 2.57.16` exacto (incluye fixes de 2.55.x–2.57.16). Próximo bump disponible: `2.58.4`, sin breaking.
2. **Inmediato:** confirmar que nada en `apps/web` importa `viem/tempo` ni los entrypoints eliminados (`viem/abi`, `viem/contract`, `viem/public`, `viem/wallet`), y que no usa `prepareRequest`.
3. **Inmediato:** tanto-widget `^0.0.5` — Saigon chainId ya corregido; 0.0.6 no está en npm.
4. **Inmediato:** RPC de Alchemy/Chainstack/dRPC verificado (Skynet ya migrado).
5. **Diferido:** NO bumpear `wagmi` v2 → v3 hasta que tanto-widget publique peer v3. El diff mínimo y la tabla de renames están en §17; el gate es `pnpm --filter web type-check`.
6. **Watch:** releases de `skymavis/tanto-kit`. Al salir tanto-widget con wagmi v3, sprint dedicado — no hotfix.
7. **Tempo Amount** (#5188): si se usa balance/allowance de Tempo, adaptar los formatters a `Amount` objects.
