# frontend-web3 — material de referencia

## 17. Wagmi v3 Migration Notes (DO NOT UPGRADE YET)

> **Wagmi v3.7.11** (2026-11-03) es la línea vigente de npm y tiene BREAKING CHANGES vs v2; 3.7.11 es patch-only (bump de `@wagmi/core` 3.6.9 + `@wagmi/connectors` 8.2.4). Las docs de v2 siguen en `2.x.wagmi.sh/react`. `@sky-mavis/tanto-widget@0.0.5` declara peer `wagmi: 2.x` — pin `wagmi: ^2` es decisión forzada, no preferencia. [fuente: wagmi releases](https://github.com/wevm/wagmi/releases), [fuente: migration guide](https://wagmi.sh/react/guides/migrate-from-v2-to-v3)

### Breaking changes resumidos

1. **Connectors como peer deps** (#4857): cada connector requiere instalar dep externa. MetaMask: `@metamask/sdk` → `@metamask/connect-evm` (#5190).
2. **Hook renames**: `useAccount` → `useConnection`, `useAccountEffect` → `useConnectionEffect`, `useSwitchAccount` → `useSwitchConnection`, `watchAccount` → `watchConnection`, `switchAccountMutationOptions` → `switchConnectionMutationOptions`.
3. **`.connectors` fuera de los hooks de conexión**: `useConnect().connectors` y `useReconnect().connectors` → `useConnectors()`; `useDisconnect().connectors` y `useSwitchConnection().connectors` → `useConnections().map(c => c.connector)`. [fuente](https://wagmi.sh/react/guides/migrate-from-v2-to-v3)
4. **`useSwitchChain().chains` eliminado** → `useChains()`. [fuente](https://wagmi.sh/react/guides/migrate-from-v2-to-v3)
5. **Nombres de mutación custom**: `connect.connect`/`connect.connectAsync` y `writeContract.writeContractAsync` → `mutate`/`mutateAsync` (alineado con TanStack Query). Impacta `connectAsync` en `Web3WalletBridge.tsx` / `MockWalletProvider.tsx` y `writeContractAsync` en `useDepositFlow.ts`. [fuente](https://wagmi.sh/react/guides/migrate-from-v2-to-v3)
6. **Tempo Amount objects** (#5188): balance/allowance reads retornan `Amount { raw, decimals, symbol }`, no bigint.
7. **TS ≥5.9.3** requerido (antes 5.0.4).
8. **`waitForTransactionReceipt` reverted fix** (#5190): ahora bounded — no se queda pending para reverted txs con fallback transports.
9. **`getTransaction` index:0 fix** (#5197): query disabled para index 0 (first tx in block).
10. **Transfer action rename** (#5121): `Actions.wallet.send` → `Actions.wallet.transfer`, `useSend` → `useTransfer`. CryptoDuels usa `useWriteContract` + `writeContractAsync` de Wagmi core → sin impacto.
11. **`signTransaction` action nuevo** (#4995): nuevo action en Wagmi core para firmar transacciones sin enviar. CryptoDuels no requiere — se envian directo via `useWriteContract`.
12. **`writeContractSync` action nuevo** (#dfe79042): version sync de `writeContract`. CryptoDuels usa async patterns → sin impacto.
13. **Tempo: `getDepositStatus` removido** (#5204): `useDepositStatus` removido → usar `useWaitForTempoBlock`. `Hooks.zone.useDepositStatus` eliminado. CryptoDuels no usa Tempo DeFi → sin impacto.
14. **`porto` connector removed** (#5214): connector legacy eliminado de Wagmi. CryptoDuels no lo usa.
15. **EIP-6963 provider setup** (#5128): v3 cambia de `multiInjectedProviderDiscovery` a `providerDiscovery` en `getDefaultConfig()`. CryptoDuels: `providerDiscovery: true` (default) reemplaza `multiInjectedProviderDiscovery: true`.

### Cuando migrar

- Esperar release de tanto-widget compatible con wagmi v3 (peer range actual: `wagmi: 2.x`, `viem: 2.x`).
- Watch: `skymavis/tanto-kit` releases.
- Planificar en sprint dedicado — no hotfix. Superficie concreta en `apps/web/src` a 2026-11-17: `useAccount` (10 archivos, incl. `ws/hooks/useWebSocket.ts`, `wallet/providers/*Bridge.tsx`), `useConnect().connectors` (`Web3WalletBridge`, `MockWalletProvider`), `connectAsync`, `writeContractAsync` (`wallet/hooks/useDepositFlow.ts`).
- Gate: `pnpm --filter web type-check` falla en cada rename, así que el compilador es la lista de tareas.

### Full migration guide

- Docs: `https://wagmi.sh/react/guides/migrate-from-v2-to-v3` (v2: `https://2.x.wagmi.sh/react`)
- PR de conectores: `https://github.com/wevm/wagmi/pull/4857`
- TX reverted fix: `https://github.com/wevm/wagmi/pull/5190`
- getTransaction index:0 fix: `https://github.com/wevm/wagmi/pull/5197`
- Tempo Amount: `https://github.com/wevm/wagmi/pull/5188`
- Transfer action rename: `https://github.com/wevm/wagmi/pull/5121`
- signTransaction action: `https://github.com/wevm/wagmi/pull/4995`
- writeContractSync action: `https://github.com/wevm/wagmi/commit/dfe790426d5ac24d55eacdf8d0193292de801911`
- Tempo `useDepositStatus` → `useWaitForTempoBlock`: `https://github.com/wevm/wagmi/pull/5204`
- `porto` connector removed: `https://github.com/wevm/wagmi/pull/5214`
- EIP-6963 provider setup: `https://github.com/wevm/wagmi/pull/5128`

**Deep dive (versiones, eth_getLogs split, plan de migracion):** [references/wagmi-viem-versions-2026.md](references/wagmi-viem-versions-2026.md)

---

## 18. Ronin L2 (OP Stack) — Estado post-hardfork

**Completado 12-may-2026, block 55,577,490.** Saigon migró el 5-feb-2026 (block 45,528,550).

| Aspecto | Impacto frontend |
|---------|-----------------|
| Chain ID 2020 | Sin cambios — no tocar config |
| Saigon chainId 202601 | Ya configurado en tanto-widget 0.0.5 |
| Bloques ~0.25s (12x más rápidos) | Reducir `refetchInterval` de 10s → 3-5s en lecturas de balance |
| Confirmaciones más rápidas | Actualizar estimaciones de UX en §9 |
| Gas pricing EIP-1559 + L1 data fee | Wagmi auto-estima — sin cambios de código |
| `eth_getLogs` no puede cruzar boundary | Split en dos ranges si hay queries históricas (ver §14 reference) |
| Skynet RPC SUNSET | Migrar a Alchemy/Chainstack/dRPC (ver §11 gotcha #13) |

---

## 19. Programmatic Modal Control (useTantoModal)

```tsx
import { useTantoModal } from "@sky-mavis/tanto-widget";
const { open, show, hide } = useTantoModal();
// show() / hide() — abrir/cerrar el modal de wallet programáticamente
// open — boolean estado actual
// Usar desde CTAs personalizados: deposit page, game lobby prompt
```

---

## 20. Reference Map

| Reference | Content | When to read |
|-----------|---------|-------------|
| [references/tanto-widget-setup.md](references/tanto-widget-setup.md) | Provider tree, config, SSR, theming, webpack fix | Setting up wallet |
| [references/wagmi-contract-patterns.md](references/wagmi-contract-patterns.md) | Full hooks with types and error handling | Writing contract calls |
| [references/duplicate-tab-prevention.md](references/duplicate-tab-prevention.md) | `useSessionGuard()` hook, `SessionGuardGate`, BroadcastChannel | Duplicate tab detection |
| [references/wagmi-viem-versions-2026.md](references/wagmi-viem-versions-2026.md) | Versions table, v2→v3 hooks rename, viem changelog, eth_getLogs split points, plan de migración | Planning a wagmi/viem/tanto bump |
| [references/eip712-vs-siwe.md](references/eip712-vs-siwe.md) | Tabla comparativa EIP-712 vs SIWE, tradeoffs, anti-patrones | Evaluando estándar de firma |
| [references/game-plugin-system.md](references/game-plugin-system.md) | GamePlugin interface, registry, interpretResult, WS client + SIWE | Game plugins, WS client |
| `money-decimal-handling` skill | BigInt, parseUnits, formatUnits, fee math | Any USDC calculation |
| `ws-protocol` skill | WS server-side, SIWE server verification, reconnect | Integrating WS |
| `docs/product/SPEC.md` §7 | Frontend spec, pages, routing | General reference |
| `docs/product/RONIN.md` | Ecosystem, addresses, SDKs | Ronin-specific config |
| `docs/product/GAMES.md` | Game logic, seed-to-result | Game plugins |
