# Wagmi v3 & Viem v2 Updates (2026) — Full Reference

> **Verificado 2026-05-29:** wagmi 3.6.11 (no usable, tanto-widget en v2; `@wagmi/core` resolved v2: `2.22.1`; wagmi resolved: `2.19.5`), viem 2.51.3 (npm latest May 2026; proyecto pinado en `^2.51.3`), tanto-widget npm latest 0.0.5 (proyecto usa `^0.0.5`). TypeScript 6.0.3 en el proyecto.
> **Ronin L2 hardfork completado** 12-may-2026 en block 55,577,490. eth_getLogs no puede cruzar ese bloque en queries históricas.

Load this when planning a dependency bump or evaluating breaking changes for `wagmi`, `@wagmi/core`, `viem`, or `@sky-mavis/tanto-*`.

## Versiones objetivo del proyecto

| Paquete | Pin actual | Resuelto (lockfile, May 2026) | Notas |
|---------|-----------|---------------------------------|-------|
| `wagmi` | `^2` | `2.19.5` (NO bumpear a v3) | tanto-widget aun en v2 |
| `@wagmi/core` | (peer) | `2.22.1` | Sube rápido en minor; revisar en cada install |
| `viem` | `^2.51.3` | `2.51.3` (latest npm, May 2026) | Nuevo en 2.51.x: builds on 2.50.x (AbortSignal en request options + `call` action, Tempo chain portable types). Patches previos: `nonce: 0` fix, stripping creds en URLs, partial event decoding. |
| `@sky-mavis/tanto-widget` | `^0.0.5` | `0.0.5` | `waypoint` config opcional; Saigon chainId `202601` corregido. |
| `@sky-mavis/tanto-wagmi` | — | `0.0.11` | Sin release 2026 |
| `typescript` | — | `6.0.3` | TS6 en el proyecto. Wagmi v3 requiere TS 5.7.3 mínimo — v2 en TS6 funciona correctamente. |

## Wagmi v3 (DO NOT upgrade yet — wait for tanto-widget support)

tanto-widget (`@sky-mavis/tanto-widget`) runs on Wagmi v2. Pin `"wagmi": "~2"` in `package.json`.

> **@wagmi/core 3.4.8** (May 2026) trae una restriccion de seguridad: `getClient` solo hidrata signing material para connectors locales. Relevante cuando hagamos la migracion futura — connectors remotos (Waypoint server-side) no recibiran el signer.

### Hooks renombrados v2 → v3

| v2 | v3 | Notes |
|----|-----|-------|
| `useAccount()` | `useConnection()` | Renamed for accuracy |
| `useAccountEffect()` | `useConnectionEffect()` | Renamed |
| `useSwitchAccount()` | `useSwitchConnection()` | Renamed |
| `useConnect().connectors` | `useConnectors()` | Separate hook |
| `useDisconnect().connectors` | `useConnections()` + map `.connector` | Separate hook |
| Custom mutate names (e.g. `sendTransaction`) | `mutate`/`mutateAsync` | TanStack Query alignment |
| TypeScript 5.0.4 | TypeScript 5.7.3 minimum | |

### New v3 hooks

- `useBlobBaseFee` — L2 blob base fee (relevant post-OP Stack migration)
- `useWriteContractSync` — synchronous write (returns hash without waiting)

### Bug fixes en v3 (relevantes para CryptoDuels)

`useWatchBlockNumber`, `useWatchBlocks`, `useWatchContractEvent`, `useWatchPendingTransactions` — fixed re-subscribe on every render. Si en v2 ves loops de re-subscripcion, es ese bug — workaround: memoizar callbacks.

## Viem v2 (current: 2.51.3 — May 2026, workspace pinned `^2.51.3`) — Key Updates

- **Multicall batching**: Enable `batch: { multicall: true }` on `createPublicClient` to batch `eth_call` requests — reduces Ronin RPC usage (100 req/s / 140k/day limit). Optional `wait` param to debounce (default 0ms).
- **`call`/`estimateGas` default to `pending` block**: Fine for CryptoDuels.
- **`parseEventLogs` RpcLog normalization**: Fixed — use for `DuelResolved` log parsing.
- **Improved partial decoding of events**: indexes missing no longer silently fail.
- **Fixed silent error in `hexToNumber`** when value exceeds safe range.
- **EIP-7702 stabilized**: Moved from `viem/experimental` to `viem` and `viem/utils`. Import directly now.
- **`prepareTransactionRequest` preserves `nonce: 0`** (`v2.48.2`, Apr 2026): bug fix — antes, nonce 0 se descartaba. Critico para operator wallet recien creada en testnet.
- **Security fix** (`v2.48.6`, May 2026): `basic-auth` credentials (`user:pass@`) se eliminan de URLs en mensajes de error. Si tu RPC usa basic-auth, las creds ya no leakean en Sentry/logs.
- **Tempo support**: `viem/tempo` entrypoint (`v2.48.0`). No relevante para Ronin. `withRelay` reemplaza `withFeePayer` (deprecated).
- **Removed**: `walletActionsErc7715` deprecated export — use `erc7715Actions` instead.
- **viem 2.50.x** (May 2026): `AbortSignal` support in request options and `call` action. Tempo chain portable types fix.
- **viem 2.51.x** (May 2026): workspace pinned `^2.51.3` — patch stability series on top of 2.50.x.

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

## tanto-widget changelog (2026)

> **npm verified 2026-05-15**: latest published = `0.0.5`. Saigon chainId fix ya incluido.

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

1. ~~Bumpear viem~~ **Ya hecho**: workspace en `^2.51.3` (incluye fix `nonce: 0`, stripping creds en errors, partial event decoding, AbortSignal support). `@wagmi/core` resolved `2.22.1`.
2. ~~Verificar tanto-widget~~ **Ya hecho**: `^0.0.5` instalado (Saigon chainId ya corregido).
3. **Inmediato**: migrar RPC de Skynet a Alchemy/Chainstack/dRPC (config arriba) si no hecho.
4. **Diferido**: NO bumpear `wagmi` v2 → v3 hasta que tanto-widget publique compatibilidad. TS6 en el proyecto no bloquea v2.
5. **Watch**: monitorear `skymavis/tanto-kit` releases. Cuando salga tanto-widget compatible con wagmi v3, planificar migracion en sprint dedicado (rename hooks, ajustar mutation calls)
