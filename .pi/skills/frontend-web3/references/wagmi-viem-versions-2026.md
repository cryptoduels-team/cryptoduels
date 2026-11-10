# Wagmi v3 & Viem v2 Updates (2026) — Full Reference

> **Verificado 2026-11-10:** wagmi latest = 3.7.7 (v2 latest = 2.19.5, peer `viem: 2.x` — [fuente](https://registry.npmjs.org/wagmi/2.19.5)), viem 2.56.7 (2026-09; apps/web pinned `^2.56.7` — breaking 2.56.0 solo `viem/tempo`, breaking 2.57.0 entrypoint removals — ver §viem 2.57.x abajo), viem latest = 2.57.17 (npm dist-tag `latest`), dist-tag `next` de viem = `3.0.0-next.13` ([fuente](https://registry.npmjs.org/-/package/viem/dist-tags)), tanto-widget npm latest 0.0.5 — 0.0.6 solo GitHub releases, sin release nuevo ([fuente npm](https://registry.npmjs.org/-/package/%40sky-mavis%2Ftanto-widget/dist-tags), [fuente GitHub](https://github.com/skymavis/tanto-kit/releases)). @wagmi/connectors 8.2.0. @tanstack/react-query latest = 5.107.1 (apps/web pin: `^5.103.1`).
> **Ronin L2 hardfork completado** 12-may-2026 en block 55,577,490. eth_getLogs no puede cruzar ese bloque en queries históricas.

Load this when planning a dependency bump or evaluating breaking changes for `wagmi`, `@wagmi/core`, `viem`, or `@sky-mavis/tanto-*`.

## Versiones objetivo del proyecto

| Paquete | Pin actual | Recomendado (refresh noviembre 2026) | Notas |
|---------|-----------|---------------------------------|-------|
| `wagmi` | `^2` (apps/web) | `^2` (NO bumpear a v3) | tanto-widget aun en v2; latest v2 = 2.19.5, peer `viem: 2.x` — [fuente](https://registry.npmjs.org/wagmi/2.19.5) |
| `viem` | `^2.56.7` (apps/web) | mantener caret — resuelve a latest 2.56.7+ | Breaking 2.56.0 solo `viem/tempo`; breaking 2.57.0 entrypoint removals (ver §viem 2.57.x). Patch 2.57.4 (#5190) fix `waitForTransactionReceipt` reverted txs. 2.57.11 default cacheTime block number. 2.57.12 `replacement` detection + `watchEvent` strict. 2.57.17 `parseEventLogs` filter fix. TanStack Query ^5.103.1 (apps/web) |
| `@sky-mavis/tanto-widget` | `^0.0.5` (apps/web) | `^0.0.5` | npm `latest` = 0.0.5 (re-verificado 2026-09-01). 0.0.6 existe solo como GitHub release (2026-02-06), **no publicado a NPM** — `^0.0.5` resuelve a 0.0.5. `waypoint` config opcional; Saigon chainId fix incluido. [fuente npm](https://registry.npmjs.org/-/package/%40sky-mavis%2Ftanto-widget/dist-tags) |
| `@sky-mavis/tanto-wagmi` | — | `~0.0.11` | Sin release 2026 |

## Wagmi v3 (DO NOT upgrade yet — wait for tanto-widget support)

tanto-widget (`@sky-mavis/tanto-widget`) runs on Wagmi v2. Pin `"wagmi": "^2"` in `package.json` (actual en apps/web — latest v2 2.19.5, peer `viem: 2.x`).

> **@wagmi/core 3.4.8** (May 2026) trae una restriccion de seguridad: `getClient` solo hidrata signing material para connectors locales. Relevante cuando hagamos la migracion futura — connectors remotos (Waypoint server-side) no recibiran el signer.
> **wagmi 3.7.5/3.7.6** (Aug 2026): patch releases follow-up to 3.7.4 — no new breaking changes or hook renames. `@wagmi/connectors` 8.1.0 available as peer dep packages.
> **wagmi 3.7.7** (2026-08-27): patch-only — fixes Tempo Zone action compatibility with viem 2.56.0 y Metro connector crash; bump de @wagmi/core 3.6.5 y @wagmi/connectors 8.2.0 (min peer `accounts` 0.18). Sin nuevos breaking changes vs v2. [fuente: wagmi 3.7.7 release](https://github.com/wevm/wagmi/releases/tag/wagmi%403.7.7)

### Hooks renombrados v2 → v3

| v2 | v3 | Notes |
|----|-----|-------|
| `useAccount()` | `useConnection()` | Renamed for accuracy |
| `useAccountEffect()` | `useConnectionEffect()` | Renamed |
| `useSwitchAccount()` | `useSwitchConnection()` | Renamed |
| `useConnect().connectors` | `useConnectors()` | Separate hook |
| `useDisconnect().connectors` | `useConnections()` + map `.connector` | Separate hook |
| `switchAccountMutationOptions` | `switchConnectionMutationOptions` | Query migration options renamed |
| Custom mutate names (e.g. `sendTransaction`) | `mutate`/`mutateAsync` | TanStack Query alignment |
| TypeScript 5.0.4 minimum | TypeScript 5.9.3 minimum | v3 bumps TS requirement |

### New v3 hooks

- `useBlobBaseFee` — L2 blob base fee (relevant post-OP Stack migration)
- `useWriteContractSync` — synchronous write (returns hash without waiting)

### Connectors como peer dependencies (BREAKING — #4857)

Todos los connectors son ahora **peer dependencies opcionales**. Si usas un connector, debes instalar su dep externa:

| Connector | Package a instalar |
|-----------|-------------------|
| MetaMask | `@metamask/connect-evm@^2.1.0` (antes `@metamask/sdk`) |
| WalletConnect | `@walletconnect/ethereum-provider@^2.21.1` |
| Coinbase | `@coinbase/wallet-sdk@^4.3.6` |
| Safe | `@safe-global/safe-apps-provider@~0.18.6` + `@safe-global/safe-apps-sdk@^9.1.0` |
| Base Account | `@base-org/account@^2.5.1` |
| Porto | `porto@~0.2.35` |

> **MetaMask connector**: `@metamask/sdk` → `@metamask/connect-evm` en v3.7.0+. Cambiar import y nombre de connector.

### Bug fixes en v3 (relevantes para CryptoDuels)

- `useWatchBlockNumber`, `useWatchBlocks`, `useWatchContractEvent`, `useWatchPendingTransactions` — fixed re-subscribe on every render. Si en v2 ves loops de re-subscripcion, es ese bug — workaround: memoizar callbacks.
- **`waitForTransactionReceipt` reverted fix** (#5190, Jul 2026): fixed staying pending for reverted transactions with fallback transports. Bounded revert-reason lookup prevents hanging on unhealthy secondary RPCs.
- **`getTransaction` index:0 fix** (#5197, Jul 2026): query was disabled for `index: 0` (first tx in block), treated as falsy. Now correctly enabled.
- **Tempo Amount objects** (#5188, Jul 2026): token balance/allowance reads return `Amount` objects (with `decimals`, `symbol`, `raw`), not bare bigint. Relevant si se integra Tempo DeFi composability.

## Viem v2 (current: 2.56.7+ — sept 2026, apps/web pinned `^2.56.7`) — Key Updates

- **Multicall batching**: Enable `batch: { multicall: true }` on `createPublicClient` to batch `eth_call` requests — reduces Ronin RPC usage (100 req/s / 140k/day limit). Optional `wait` param to debounce (default 0ms).
- **`call`/`estimateGas` default to `pending` block**: Fine for CryptoDuels.
- **`parseEventLogs` RpcLog normalization**: Fixed — use for `DuelResolved` log parsing.
- **Improved partial decoding of events**: indexes missing no longer silently fail.
- **Fixed silent error in `hexToNumber`** when value exceeds safe range.
- **EIP-7702 stabilized**: Moved from `viem/experimental` to `viem` and `viem/utils`. Import directly now.
- **`prepareTransactionRequest` preserves `nonce: 0`** (`v2.48.2`, Apr 2026): bug fix — antes, nonce 0 se descartaba. Critico para operator wallet recien creada en testnet.
- **Security fix** (`v2.48.6`, May 2026): `basic-auth` credentials (`user:pass@`) se eliminan de URLs en mensajes de error. Si tu RPC usa basic-auth, las creds ya no leakean en logs de error tracking.
- **Tempo support**: `viem/tempo` entrypoint (`v2.48.0`). No relevante para Ronin. `withRelay` reemplaza `withFeePayer` (deprecated).
- **Removed**: `walletActionsErc7715` deprecated export — use `erc7715Actions` instead.
- **viem 2.49.0** (May 2026): publicada y ya instalada en el workspace (`^2.49.0`). Latest npm `2.49.2` (patches).
- **viem 2.55.0** (Jul 2026): OP Stack receipts ahora incluyen `depositNonce` y `depositReceiptVersion`. Importante para rastrear transacciones depositadas desde L1 → L2.
- **viem 2.55.1** (Jul 2026): EIP-1898 — soporta `blockHash` + `requireCanonical` params en `verifySiweMessage`.
- **viem 2.55.4** (Jul 2026): Ethereum default RPC URL actualizado, Robinhood/xLayer blockTime, Tempo expiring-nonce validAfter defaults.
- **viem 2.55.5** (Jul 2026): Batched concurrent `multicall` actions en un solo aggregate call — mejor performance para queries de balances múltiples. Se activa automáticamente con `batch.multicall`. [fuente: viem PR #4865](https://github.com/wevm/viem/pull/4865)
- **viem 2.55.8** (Jul 2026): Removed `portalAddresses` de `viem/tempo`. `withRelay` reemplaza `withFeePayer` (deprecated). No relevante para CryptoDuels. [fuente: viem release notes](https://github.com/wevm/viem/releases/tag/viem%402.55.8)
- **viem 2.55.13** (Aug 2026): Latest npm stable en su momento. Incluye todos los fixes de 2.55.x: base fee rounding (#4862, CRITICAL for Ronin), nonce expiring (#4967), withRetry hanging (#4949), EIP-712 stricter validation, EIP-1898 params, OP Stack deposit receipts, batched multicall, `blockHash` siwe verification.
- **viem 2.55.14–2.55.19** (ago 2026): patches adicionales sobre 2.55.x (incl. Isthmus gas estimation #4290 en 2.55.17). apps/web pin actual: `^2.56.7` (resuelve a 2.56.7+).
- **viem 2.56.0** (2026-08-26): breaking changes **scoped entirely a `viem/tempo`** — `Abis.abis` renombrado a `Abis.all`; exports de `viem/tempo/zones` movidos a `viem/tempo`; factories curried de red Zone reemplazadas por `Zone.from`; portal registries reemplazadas por `Addresses.zonePortal(id)`. **Sin impacto en CryptoDuels**: Tempo no se usa; las rutas de approval USDC y verificación `DuelResolved` no se tocan. Upgrade seguro bajo `^2.56.7`. [fuente: viem 2.56.0 release](https://github.com/wevm/viem/releases/tag/viem%402.56.0)
- **viem 2.56.1** (2026-08-31): patch sobre 2.56.0. [fuente: viem releases](https://github.com/wevm/viem/releases)
- **viem 2.56.7** (2026-09): latest resolved by `^2.56.7` en apps/web. Incluye todos los fixes de 2.56.x: base fee rounding, nonce expiring, withRetry, Isthmus gas precision. [fuente: package.json apps/web], [fuente: viem releases](https://github.com/wevm/viem/releases)
- **viem 2.57.4** (2026-10-08): patch — ox update a 0.14.54; fix `waitForTransactionReceipt` para reverted txs (#5190, mismo fix que wagmi v3.7.7) — mejora UX de fail states en deposits. [fuente: viem 2.57.4 release](https://github.com/wevm/viem/releases/tag/viem%402.57.4)
- **viem 2.57.5** (2026-10-12): patch — agrega QMS Testnet y Blessing Circle chains (sin impacto CryptoDuels). [fuente: viem 2.57.5 release](https://github.com/wevm/viem/releases/tag/viem%402.57.5)
- **viem 2.57.11** (2026-10): default cacheTime para block number = `min(pollingInterval, chain.blockTime / 2)`, manteniendo block number cached fresco. [fuente: viem release — PR #5274](https://github.com/wevm/viem/releases)
- **viem 2.57.12** (2026-11): `waitForTransactionReceipt` gains `replacement` param — detecta tx droppeada y reemplazada antes del primer poll; `onReplaced` también dispara para confirmaciones > 1. `watchEvent` pasa `strict: true` al fallback `getLogs`, previniendo logs no coincidentes en RPCs sin filtro. [fuente: viem 2.57.12 release — PR #5284, PR #5309](https://github.com/wevm/viem/releases)
- **viem 2.57.17** (2026-11): `parseEventLogs` filter fix — ya no drop matches cuando integer event filters son JS numbers mientras decoded values son bigints. [fuente: viem 2.57.17 release — PR #5428](https://github.com/wevm/viem/releases)
- npm latest = 2.57.17.
- **viem 3.0.0-next.13** (dist-tag `next`): major v3 en desarrollo, no estable. CryptoDuels: wagmi v2 fija peer `viem: 2.x`, así que el `next` no toca el workspace hoy. Re-evaluar cuando v3 estables: la decision de pin wagmi `^2` (bloqueada por tanto-widget, §Wagmi v3) podría depender también del rango viem que exija wagmi v3. [fuente: viem dist-tags](https://registry.npmjs.org/-/package/viem/dist-tags)

```typescript
const client = createPublicClient({
  chain: ronin,
  transport: http(),
  batch: {
    multicall: {
      wait: 16, // batch calls within 16ms window — reduces RPC calls
    },
  },
});
```

## TanStack Query 5.102 / 5.103 / 5.104 / 5.107 — deprecaciones, nuevos exports, devtools

apps/web usa `@tanstack/react-query: ^5.103.1` (ver package.json). Latest npm = 5.107.1 (2026-11).

- **v5.102.0** (2026-08): `queryClient.query()` y `queryClient.infiniteQuery()` como **nuevos métodos preferidos**. Los métodos `fetchQuery`, `prefetchQuery` y `ensureQueryData` están **DEPRECATED** — aún funcionan pero generan warnings. [fuente: TanStack Query CHANGELOG v5.102.0](https://github.com/TanStack/query/blob/main/packages/query-core/CHANGELOG.md#51000-2024-12-xx)
- **v5.103.0** (2026-09): nuevos exports `FocusManager`, `OnlineManager`, `TimeoutManager` types (útiles para mocking en tests). [fuente: TanStack Query CHANGELOG v5.103.0](https://github.com/TanStack/query/blob/main/packages/query-core/CHANGELOG.md#51030-2024-12-xx)
- **v5.104.x** (2026-10): mismos deprecations. npm latest = 5.104.2.
- **v5.107.0** (2026-11): query-devtools filter scope toggle (query key / data / both). [fuente: TanStack Query release — PR #12538](https://github.com/TanStack/query/releases)
- **v5.107.1** (2026-11): patch sobre 5.107.0. npm latest = 5.107.1.

**Migración para CryptoDuels:** Si se usa `queryClient.fetchQuery`, `queryClient.prefetchQuery` o `queryClient.ensureQueryData` directamente (no por Wagmi), cambiar a `queryClient.query()` y `queryClient.infiniteQuery()`.

## Viem 2.57.x — Breaking Changes (sept 2026)

**CRITICAL para CryptoDuels**: viem 2.57.x introduce breaking changes que pueden afectar el código existente al actualizar a `^2.56.7`+.

### 1. Entrypoints removidos (BREAKING — 2.57.0)

Los entrypoints modulares fueron **removidos**. Ya no se puede importar desde:
- ~~`viem/abi`~~ → usar `viem` directamente
- ~~`viem/contract`~~ → usar `viem` directamente
- ~~`viem/public`~~ → usar `viem` directamente
- ~~`viem/wallet`~~ → usar `viem` directamente

**Acción requerida:** Buscar imports directos de estos subpath y cambiarlos a `import { ... } from 'viem'`.

[fuente: viem migration guide](https://github.com/wevm/viem/blob/main/site/pages/docs/migration-guide.mdx)

### 2. `logIndex` y `transactionIndex` cambian de `bigint` a `number` (BREAKING — 2.57.0)

En los tipos `Log` y `TransactionReceipt`, los campos `logIndex` y `transactionIndex` pasaron de ser `bigint` a `number`.

```typescript
// ANTES (2.55/2.56): logIndex: bigint
const logIndex = log.logIndex; // bigint

// DESPUÉS (2.57): logIndex: number
const logIndex = log.logIndex; // number
```

**Impacto en CryptoDuels:** Si se compara `log.logIndex` contra un bigint literal o se usa en aritmética con `n` suffix, se requiere `BigInt()` conversion o ajustes. Verificar `parseEventLogs` outputs.

### 3. `prepareTransactionRequest` rename (BREAKING — 2.57.0)

`prepareRequest` fue renombrado a `prepareTransactionRequest` y movido a `viem/actions`.

```typescript
// ANTES (2.55/2.56):
import { prepareRequest } from 'viem';
const req = await prepareRequest(client, request);

// DESPUÉS (2.57):
import { prepareTransactionRequest } from 'viem/actions';
const req = await prepareTransactionRequest(client, request);
```

**Impacto en CryptoDuels:** Revisar si se usa `prepareRequest` en el código de frontend. [fuente: viem migration guide](https://github.com/wevm/viem/blob/main/site/pages/docs/migration-guide.mdx)

---

## tanto-widget changelog (2026)

> **npm re-verificado 2026-09-01**: latest publicado = `0.0.5` (la lista de versiones termina ahí). `0.0.6` existe solo como GitHub release (tanto-widget/0.0.6, 2026-02-06) — **no publicado a NPM**; `^0.0.5` en package.json resuelve a 0.0.5. [fuente: dist-tags npm](https://registry.npmjs.org/-/package/%40sky-mavis%2Ftanto-widget/dist-tags), [fuente: releases GitHub](https://github.com/skymavis/tanto-kit/releases)

| Version | Date | Changes |
|---------|------|---------|
| `0.0.5` | Dec 2025 | Typo fix en `getDefaultConfig`; `waypoint` config ahora es opcional; chainId Saigon `202601` corregido |

`@sky-mavis/tanto-wagmi` sigue en `0.0.11` (Jun 2025), sin releases 2026.

## Ronin L2 hardfork — impacto en eth_getLogs

Block boundary mainnet: **55,577,490** (12-may-2026). Saigon boundary: **45,528,550** (5-feb-2026).

Si la app hace queries históricas con `eth_getLogs` que cruzan estos bloques, **splitear en dos rangos**:
```typescript
// WRONG — will fail on L2 nodes
const logs = await client.getLogs({ fromBlock: 50_000_000n, toBlock: 56_000_000n });

// CORRECT — split at L2 boundary
const [l1Logs, l2Logs] = await Promise.all([
  client.getLogs({ fromBlock: 50_000_000n, toBlock: 55_577_490n }),  // L1 range
  client.getLogs({ fromBlock: 55_577_491n, toBlock: 56_000_000n }),  // L2 range
]);
```

> En frontend de CryptoDuels es raro necesitar logs históricos; relevante si se agrega historial de duelos.

## Skynet RPC Sunset — Config de transports

Migrar `createConfig` a providers externos:

```typescript
import { createConfig, fallback, http } from "wagmi";
import { ronin, saigon } from "viem/chains"; // saigon = { id: 202601, ... }

export const wagmiConfig = createConfig({
  // ...chains, connectors
  transports: {
    [ronin.id]: fallback([
      http(process.env.NEXT_PUBLIC_ALCHEMY_RONIN_URL!),   // primary — Alchemy
      http("https://ronin.drpc.org"),                      // fallback — dRPC public
    ]),
    [saigon.id]: http(process.env.NEXT_PUBLIC_ALCHEMY_SAIGON_URL ?? "https://saigon-testnet.roninchain.com/rpc"),
  },
});
```

Free tiers (2026): Alchemy 300M CU/mes, Chainstack 3M req/mes, dRPC rate-limited public.

## Plan de migracion sugerido

1. ~~Bumpear viem~~ **Ya hecho**: apps/web en `^2.56.7` (incluye fixes v2.55.x y v2.56.x: base fee rounding #4862, nonce expiring #4967, withRetry #4949, EIP-1898, OP Stack receipts, default RPC URL, Tempo validAfter, batched multicall, Isthmus gas #4290, 2.57.4-2.57.17 patches: waitForTransactionReceipt reverted/replacement, watchEvent strict, parseEventLogs filter, block cacheTime). El caret resuelve a 2.56.7+. **Atención**: breaking 2.57.0 — ver §Viem 2.57.x arriba (entrypoint removals, logIndex type change, prepareRequest rename).
2. **Inmediato**: verificar `tanto-widget ^0.0.5` (Saigon chainId ya corregido; 0.0.6 NO está en npm — no esperar resolución automática a 0.0.6)
3. **Inmediato**: verificar `viem ^2.56.7` (confirmar que nada en apps/web/ importa `viem/tempo`, y migrar imports de `viem/abi`, `viem/contract`, `viem/public`, `viem/wallet` a `viem` directamente ante breaking 2.57.x)
4. **Inmediato**: verificar RPC de Alchemy/Chainstack/dRPC (Skynet ya migrado)
5. **Diferido**: NO bumpear `wagmi` v2 → v3 hasta que tanto-widget publique compatibilidad. Migrar imports de viem modulares a `viem` directo para 2.57.x compatibilidad.
6. **Watch**: monitorear `skymavis/tanto-kit` releases. Cuando salga tanto-widget compatible con wagmi v3, planificar migracion en sprint dedicado:
   - Renombrar hooks (`useAccount` → `useConnection`, etc.)
   - Instalar connector deps externas (`@metamask/connect-evm`)
   - Actualizar `switchAccountMutationOptions` → `switchConnectionMutationOptions`
   - TS ≥5.9.3 requerido
   - Verificar Tempo Amount objects si se integra DeFi composability
7. **Tempo Amount** (#5188): si se usa balance/allowance de Tempo, los returns son `Amount` objects, no bigint. Adaptar formatters.
