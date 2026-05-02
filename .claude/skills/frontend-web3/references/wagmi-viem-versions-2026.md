# Wagmi v3 & Viem v2 Updates (2026) — Full Reference

> **Verificado 2026-05-02:** wagmi 3.6.9 (May 1), viem 2.48.8 (May 2), tanto-widget 0.0.6 (Feb 6).

Load this when planning a dependency bump or evaluating breaking changes for `wagmi`, `@wagmi/core`, `viem`, or `@sky-mavis/tanto-*`.

## Versiones objetivo del proyecto

| Paquete | Pin actual | Recomendado (refresh mayo 2026) | Notas |
|---------|-----------|---------------------------------|-------|
| `wagmi` | `~2.x` | `~2.x` (NO bumpear a v3) | tanto-widget aun en v2 |
| `viem` | `2.47.5` | `~2.48.8` | Solo patches + Tempo zones; bug fix `nonce: 0` y stripping de credenciales en URLs |
| `@sky-mavis/tanto-widget` | — | `~0.0.6` | Saigon chainId fix; `0.0.5` hizo `waypoint` opcional |
| `@sky-mavis/tanto-wagmi` | — | `~0.0.11` | Sin release 2026 |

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

## Viem v2 (current: 2.48.8 — May 2026) — Key Updates

- **Multicall batching**: Enable `batch: { multicall: true }` on `createPublicClient` to batch `eth_call` requests — reduces Ronin RPC usage (100 req/s / 140k/day limit). Optional `wait` param to debounce (default 0ms).
- **`call`/`estimateGas` default to `pending` block**: Fine for CryptoDuels.
- **`parseEventLogs` RpcLog normalization**: Fixed — use for `DuelResolved` log parsing.
- **EIP-7702 stabilized**: Moved from `viem/experimental` to `viem` and `viem/utils`. Import directly now.
- **`prepareTransactionRequest` preserves `nonce: 0`** (`v2.48.2`, Apr 2026): bug fix — antes, nonce 0 se descartaba. Critico para operator wallet recien creada en testnet.
- **Security fix** (`v2.48.6`, May 2026): `basic-auth` credentials (`user:pass@`) se eliminan de URLs en mensajes de error. Si tu RPC usa basic-auth, las creds ya no leakean en Sentry/logs.
- **Tempo support**: `viem/tempo` entrypoint (`v2.48.0`). No relevante para Ronin. `withRelay` reemplaza `withFeePayer` (deprecated).
- **Removed**: `walletActionsErc7715` deprecated export — use `erc7715Actions` instead.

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

| Version | Date | Changes |
|---------|------|---------|
| `0.0.6` | Feb 6, 2026 | `fix: change saigon chainId` — corrige el chainId post L2 migration (`202601`) |
| `0.0.5` | Dec 2025 | Typo fix en `getDefaultConfig`; `waypoint` config ahora es opcional |

`@sky-mavis/tanto-wagmi` sigue en `0.0.11` (Jun 2025), sin releases 2026.

## Plan de migracion sugerido

1. **Inmediato**: bumpear `viem` `2.47.5 → 2.48.8` (solo patches, beneficios de seguridad y bug fixes)
2. **Inmediato**: bumpear `tanto-widget` a `~0.0.6` para chainId Saigon correcto
3. **Diferido**: NO bumpear `wagmi` v2 → v3 hasta que tanto-widget publique compatibilidad
4. **Watch**: monitorear `skymavis/tanto-kit` releases. Cuando salga tanto-widget compatible con wagmi v3, planificar migracion en sprint dedicado (rename hooks, ajustar mutation calls)
