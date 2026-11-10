---
name: rns-integration
description: >-
  Ronin Name Service (RNS) integration — display .ron names instead of
  truncated addresses in lobby and duel screens. useRnsName/useRnsAddress
  hooks bundled natively in tanto-widget v0.0.5+, con chainId,
  graceful fallback on resolution failure, RNS contract addresses,
  batch resolution via useReadContracts, caching strategy (staleTime largo),
  input field resolution with debounce, duel screen pattern (alice.ron vs 0xdef...123),
  identity anti-pattern, tanto-widget embedded widget y modal control,
  Ronin Stash migration de Waypoint (extendido a Sep 30 2026), .ron.id ENS cross-chain bridge,
  OP Stack post-L2 status, project wrapper hooks.
  Triggers on RNS, .ron, name resolution, useRnsName, useRnsAddress,
  display name, address display, Ronin Name Service, batch resolution,
  PlayerName, player address, chainId, RNS_RESOLVER_ADDRESSES,
  tanto-widget, TantoEmbeddedWidget, useTantoModal.
trigger: "cuando se muestra un address de jugador en la UI"
scope: web3
auto_invoke:
  - "Displaying player addresses in lobby or duel screens"
  - "Resolving .ron names from addresses"
  - "Formatting wallet addresses for display"
  - "Input fields accepting Ronin addresses or .ron names"
  - "Batch resolving names for player lists or leaderboards"
  - "Using tanto-widget RNS hooks"
  - "TantoEmbeddedWidget embedder pattern"
allowed-tools: Read Edit Write Glob Grep Bash
metadata:
  filePattern:
    - "**/lobby/**"
    - "**/duels/**"
    - "**/*Address*"
    - "**/*Player*"
    - "**/*Rns*"
    - "**/*rns*"
  priority: 60
  updated: "2026-11-10"
---

# RNS Integration Skill

> Verified: 2026-11-10 — Contract addresses confirmed unchanged post-L2 hardfork (May 12 2026). **Version status:** npm `@sky-mavis/tanto-widget` `latest` is **0.0.5** (https://registry.npmjs.org/-/package/%40sky-mavis%2Ftanto-widget/dist-tags); **0.0.6 exists only as a GitHub release (Feb 6 2026, Saigon chainId `202601` fix PR #72) and is NOT published to npm** (https://github.com/skymavis/tanto-kit/releases/tag/tanto-widget/0.0.6). The project pins `@sky-mavis/tanto-widget: ^0.0.5` (apps/web/package.json), so features exclusive to 0.0.6+ remain unavailable via the npm package (multi-injected provider discovery). Both `TantoEmbeddedWidget` and `useTantoModal` ARE exported from npm 0.0.5. The RNS hooks (useRnsName, useRnsAddress) DO ship in the npm-published 0.0.5 (https://docs.skymavis.com/ronin/wallet/tutorials/tanto-widget). wagmi `^2` (project pin; latest v2 = 2.19.5 — https://registry.npmjs.org/wagmi), viem `^2.56.7` — **2.57.17 is dist-tag `latest` (v2.57.x chain); the caret `^2.56.7` SÍ includes 2.57.x, so the project resolves 2.56.7 solely via `pnpm-lock.yaml` + CI `--frozen-lockfile`** (see §7 below). TanStack Query **5.107.1** (latest, no changes relevant to RNS). Project hooks: useRnsNameForAddress for single resolution, useBatchRnsNames + formatRnsDisplay for batch. chainId required pattern, isLoading skeleton animation, batch return type RnsNameResult[]. Ronin Waypoint deprecated → Ronin Stash (Privy) — deadline extended to Sep 30 2026 (https://x.com/TheRoninRadio/status/2091194686388232668). Wagmi v3 connectors separated as peer deps (BREAKING, see #5214 — https://github.com/wevm/wagmi/pull/5214). RNS frontend guidelines: tier indicators, hover-to-expand truncation, combined display pattern.

## 1. What is RNS

Ronin Name Service (.ron) resuelve direcciones Ronin a nombres legibles. Hooks bundled en tanto-widget v0.0.5+.

---

## 2. Hooks from tanto-widget

`useRnsName(address)` -> `name | undefined`
`useRnsAddress(name)` -> `address | undefined`

Nota: Ambos hooks bundled natively en tanto-widget. No instalar libreria extra.

---

## 3. Caching Strategy

RNS names change very infrequently — a domain transfer or expiry is a rare event. This justifies an aggressive cache policy.

```typescript
// In your QueryClient setup (apps/web/src/lib/queryClient.ts)
import { QueryClient } from '@tanstack/react-query';

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // RNS-specific overrides applied via queryKey prefix in the hook layer,
      // or accept the global default below as a reasonable baseline.
      staleTime: 1000 * 60 * 60 * 24, // 24 hours — names rarely change
      gcTime: 1000 * 60 * 60 * 24 * 7, // 7 days in memory
    },
  },
});
```

**Why 24h and not `Infinity`:** Names can expire (90-day grace) or be transferred. `Infinity` risks showing stale names to users who have sold or let their domain lapse. 24h is a safe balance — fresh enough to catch transfers within a day, stale enough to avoid excessive RPC calls.

**Do not add your own localStorage cache layer** on top. TanStack Query's built-in cache + these TTLs are sufficient. Adding a second cache layer introduces desync bugs.

> TanStack Query 5.102 (Aug 2026) — new `queryClient.query()` and `queryClient.infiniteQuery()` methods for type-safe data access; older `queryClient.$query` / `queryClient.$infiniteQuery` are now deprecated (PR #12096 — https://github.com/TanStack/query/blob/main/packages/query-core/CHANGELOG.md). Impact: tanto-widget hooks internally use these methods — no action required since hooks abstract the API, but if you reference `queryClient.$query` directly in your code, migrate to `queryClient.query()`. Legacy `partialMatchKey` perf fix (PR #11084, Jul 2026) still applies: batch resolution queries with array-type query keys see reduced computation. Source: https://github.com/TanStack/query/pull/11084

## 4. Display Pattern — PlayerName Component

Reusable component: show `.ron` name if resolved, fall back to truncated address. Never block render on resolution.

```typescript
// apps/web/src/shared/ui/PlayerName.tsx
'use client';

import { useRnsName } from '@sky-mavis/tanto-widget';
import { m } from 'motion/react';
import { truncateAddress } from '@/shared/lib/format';
import { CHAIN_ID } from '@/contracts/addresses';

interface PlayerNameProps {
  address: string;
  className?: string;
}

export function PlayerName({ address, className }: PlayerNameProps) {
  const { data: rnsName, isLoading } = useRnsName({
    address: address as `0x${string}`,
    chainId: CHAIN_ID,
  });

  // Graceful fallback: show truncated address while loading or on failure
  const displayName = rnsName || truncateAddress(address);

  return (
    <span className={className} title={address}>
      {isLoading && !rnsName ? (
        // Skeleton fade animation (per GGA rule D4 — use Framer Motion, not CSS animate-pulse)
        <m.span
          className="inline-block"
          animate={{ opacity: [0.4, 0.8, 0.4] }}
          transition={{ duration: 1.2, repeat: Infinity, ease: 'easeInOut' }}
        >
          {truncateAddress(address)}
        </m.span>
      ) : (
        displayName
      )}
    </span>
  );
}
```

Usage in lobby or duel screen:

```typescript
<PlayerName address={player.address} className="font-mono text-sm" />
```

## 5. Duel Screen Pattern

The most common CryptoDuels use case: show both players side by side. One might have a `.ron` name, the other might not.

```typescript
// apps/web/src/duels/components/DuelHeader.tsx
'use client';

import { PlayerName } from '@/wallet/components/PlayerName';

interface DuelHeaderProps {
  player1: `0x${string}`;
  player2: `0x${string}`;
}

export function DuelHeader({ player1, player2 }: DuelHeaderProps) {
  return (
    <div className="flex items-center gap-3 font-mono text-sm">
      <PlayerName address={player1} />
      <span className="text-muted-foreground">vs</span>
      <PlayerName address={player2} />
    </div>
  );
}

// Renders: "alice.ron  vs  0xdef...123"
// or:      "0xabc...456 vs  0xdef...123"
// or:      "alice.ron  vs  bob.ron"
```

**Rule:** Never show only `.ron` names without the address fallback. A player with no registered name should see the truncated address — not a blank or an error state.

## 6. Batch Resolution — Player Lists

For lobby player lists and leaderboards where you need to resolve many addresses at once, use `useReadContracts` (Wagmi v2) directly against the Public Resolver. This batches all calls into a single multicall, avoiding N individual RPC requests.

```typescript
// apps/web/src/shared/hooks/useBatchRnsNames.ts
'use client';

import { type Address, namehash } from 'viem';
import { useReadContracts } from 'wagmi';
import { truncateAddress } from '@/shared/lib/format';

// RNS Public Resolver ABI — minimal subset for name() lookup.
// Inline instead of importing from tanto-widget internals (not re-exported).
const RNS_NAME_ABI = [
  {
    inputs: [{ internalType: 'bytes32', name: 'node', type: 'bytes32' }],
    name: 'name',
    outputs: [{ internalType: 'string', name: '', type: 'string' }],
    stateMutability: 'view',
    type: 'function',
  },
] as const;

// RNS Public Resolver address per chain
// NOTE: This address differs from the one in the RNS deployments docs table.
// The project uses 0xa4cb3a487894c9a4b52f9a464067dba5b61c574e for both mainnet & Saigon.
// If using the docs table address (0xadb077...), verify which resolver the network expects.
const RNS_RESOLVER_ADDRESSES: Record<number, Address> = {
  2020: '0xa4cb3a487894c9a4b52f9a464067dba5b61c574e', // Ronin Mainnet
  202601: '0xa4cb3a487894c9a4b52f9a464067dba5b61c574e', // Saigon Testnet
};

interface UseBatchRnsNamesOptions {
  addresses: string[];
  chainId?: number; // Default: 2020 (Ronin Mainnet)
}

interface RnsNameResult {
  address: string;
  name: string | null;
  isLoading: boolean;
  isError: boolean; // true when the contract read failed (RPC error, revert, network)
}

/**
 * Batch resolve multiple wallet addresses to their RNS names (.ron).
 * Returns an array of RnsNameResult (one per input address).
 * Falls back to truncated addresses on failure.
 *
 * @security RNS names are transferable NFTs — NEVER use as stable player identity.
 */
export function useBatchRnsNames({
  addresses,
  chainId = 2020,
}: UseBatchRnsNamesOptions): RnsNameResult[] {
  const resolverAddress = RNS_RESOLVER_ADDRESSES[chainId];

  const contracts = addresses.map((address) => ({
    address: resolverAddress,
    abi: RNS_NAME_ABI,
    functionName: 'name' as const,
    args: [namehash(`${address.toLowerCase().slice(2)}.addr.reverse`)] as const,
    chainId,
  }));

  const { data, isLoading } = useReadContracts({ contracts });

  return addresses.map((address, index) => {
    const result = data?.[index];
    const rnsName = result?.status === 'success' ? result.result : null;
    const isError = result?.status === 'failure' || (data === undefined && !isLoading);

    return { address, name: rnsName || null, isLoading, isError };
  });
}

/**
 * Format a batch RNS result for display.
 * Returns the .ron name if available, otherwise truncated address.
 */
export function formatRnsDisplay(result: RnsNameResult): string {
  return result.name || truncateAddress(result.address);
}
```

Usage in lobby list:

```typescript
// apps/web/src/lobby/components/PlayerList.tsx
'use client';

import { useBatchRnsNames, formatRnsDisplay } from '@/shared/hooks/useBatchRnsNames';

interface PlayerListProps {
  players: { address: string; joinedAt: number }[];
}

export function PlayerList({ players }: PlayerListProps) {
  const addresses = players.map((p) => p.address);
  const results = useBatchRnsNames({ addresses });

  return (
    <ul>
      {players.map((player) => {
        const result = results.find((r) => r.address === player.address);
        return (
          <li key={player.address} title={player.address}>
            <span className="font-mono text-sm">
              {result ? formatRnsDisplay(result) : player.address}
            </span>
          </li>
        );
      })}
    </ul>
  );
}
```

> **Wagmi multicall gotcha (Nov 2025, issue #4856):** There is a known bug where `useReadContracts` may only include one call in the multicall aggregate even when batching is enabled. If you observe N individual RPC calls instead of one multicall, pin wagmi to a version that has the fix, or verify by checking network requests in DevTools. The `tanto-widget` peer dep requires `wagmi: 2.x` — latest v2 is 2.19.5.

> **Public Resolver address note (Oct 2026):** The project's `RNS_RESOLVER_ADDRESSES` uses `0xa4cb3a487894c9a4b52f9a464067dba5b61c574e` for both mainnet and Saigon, which differs from the address documented in Sky Mavis RNS deployments (`0xadb077d236d9e81fb24b96ae9cb8089ab9942d48`). **DISCREPANCY NOT RESOLVED.** Use the project's address in code. To verify: call `eth_call` against the Ronin node for `name(bytes32)` on `0xa4cb3a...` vs `0xadb077...` with `namehash("addr.reverse")` for a known address — the resolver that returns a `.ron` name is the correct one. See §10 of references/ for the full contract table with both addresses.

## 7. viem 2.57.x — Breaking Changes (Dentro del Range Actual)

viem **2.57.17** (latest, v2.57.x chain) introduce breaking changes que impactan cualquier código que dependa de entrypoints modulares o de tipos de receipt/logs. **El proyecto pinnea `viem@^2.56.7`** — el caret `^2.56.7` (= `>=2.56.7 <3.0.0`) **SÍ incluye 2.57.x** (`semver.satisfies("2.57.17", "^2.56.7")` → `true`). El proyecto resuelve **2.56.7** únicamente por `pnpm-lock.yaml` (CI: `--frozen-lockfile`); un `pnpm update` desbloqueado instalaria viem 2.57.17 (`latest`, v2.57.x chain). Tratar el bump como una migration controlada.

> **viem 2.57.11 — Default block-number cacheTime:** `min(pollingInterval, chain.blockTime / 2)`. Esto hace que las lecturas on-chain en lote (`useReadContracts` para batch resolution) sean más frescas en Ronin (~200ms block time), pero también más frecuentes. No afecta la semántica RNS, solo la frecuencia de RPC. Source: https://github.com/wevm/viem/releases

### Breaking changes documentados

1. **Entry points modulares eliminadas** (https://github.com/wevm/viem/blob/main/site/pages/docs/migration-guide.mdx):
   - `viem/abi` → usar `viem` direct
   - `viem/contract` → usar `viem` direct
   - `viem/public` → usar `viem` direct
   - `viem/wallet` → usar `viem` direct

   Impacto en CryptoDuels: el código actual importa desde `viem` direct (`namehash`, `type Address`), no desde entrypoints modulares eliminadas. **Sin impacto directo**. Pero cualquier import `viem/contract` o `viem/public` externo que se añada necesitará migrar a `from 'viem'`.

2. **`logIndex` / `transactionIndex` ahora `number` (no `bigint`)**:
   - En tipos `Log` y `TransactionReceipt` de viem, `logIndex` y `transactionIndex` pasaron de `bigint` a `number`.
   - Impacto: cualquier código que haga arithmetic con estos valores (por ej. `logIndex + 1n`) se romperá al bump a 2.57.x. En CryptoDuels, la RNS integration no usa estos campos directamente.

### Decision para el bump

- **NO bump a 2.57.17** mientras `package.json` tenga `viem: ^2.56.7`.
- Cuando se haga el bump a `^2.57.x`:
  1. Revisar todos los imports `viem/*` → cambiar a `from 'viem'`
  2. Revisar cualquier uso de `logIndex`/`transactionIndex` → eliminar BigInt ops
  3. Actualizar esta skill con los cambios verificados

## 8. Input Resolution Pattern — RnsAddressInput

For input fields where users can type a `.ron` name or a hex address. Wait until user types `.ron` TLD or 0.2-1.0s after typing stops before resolving.

```typescript
// apps/web/src/wallet/ui/RnsAddressInput.tsx
'use client';

import { useRnsAddress } from '@sky-mavis/tanto-widget';
import { useId, useState } from 'react';
import { CHAIN_ID } from '@/contracts/addresses';
import { cn } from '@/shared/lib/cn';

interface RnsAddressInputProps {
  onResolve: (address: `0x${string}`) => void;
  placeholder?: string;
  disabled?: boolean;
  className?: string;
}

/**
 * Input that resolves .ron names to hex addresses.
 * Accepts .ron names or raw hex addresses. Shows resolution status.
 */
export function RnsAddressInput({
  onResolve,
  placeholder = 'player.ron o 0x...',
  disabled = false,
  className,
}: RnsAddressInputProps) {
  const errorId = useId();
  const [inputValue, setInputValue] = useState('');
  const [status, setStatus] = useState<'idle' | 'resolving' | 'resolved' | 'error'>('idle');
  const [resolvedAddress, setResolvedAddress] = useState<string | null>(null);

  const isRonName = inputValue.endsWith('.ron') && inputValue.length > 4;
  const { data: rnsAddress, isLoading } = useRnsAddress({
    name: isRonName ? inputValue : undefined,
    chainId: CHAIN_ID,
  });

  function handleSubmit(value: string) {
    const trimmed = value.trim();
    if (!trimmed) return;

    if (/^0x[0-9a-fA-F]{40}$/.test(trimmed)) {
      setStatus('resolved');
      setResolvedAddress(trimmed);
      onResolve(trimmed as `0x${string}`);
      return;
    }

    if (isRonName && rnsAddress) {
      setStatus('resolved');
      setResolvedAddress(rnsAddress);
      onResolve(rnsAddress);
      return;
    }

    if (isRonName && isLoading) {
      setStatus('resolving');
      return;
    }

    setStatus('error');
    setResolvedAddress(null);
  }

  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      <input
        type="text"
        value={inputValue}
        onChange={(e) => { setInputValue(e.target.value); setStatus('idle'); setResolvedAddress(null); }}
        placeholder={placeholder}
        disabled={disabled}
        onKeyUp={(e) => { if (e.key === 'Enter') handleSubmit(inputValue); }}
        onBlur={() => handleSubmit(inputValue)}
        autoComplete="off"
        className={cn('w-full rounded-full border bg-background px-4 py-3')}
      />
      {status === 'resolving' && <span aria-live="polite">Resolviendo nombre RNS...</span>}
      {status === 'resolved' && resolvedAddress && (
        <span aria-live="polite">
          {isRonName ? `${inputValue} → ` : ''}{resolvedAddress.slice(0, 6)}...{resolvedAddress.slice(-4)}
        </span>
      )}
      {status === 'error' && <span role="alert">Formato no válido: introduce un nombre .ron o una dirección 0x...</span>}
    </div>
  );
}
```

## Reference material

El contenido de profundidad de este documento vive en [`references/8-truncation-helper.md`](references/8-truncation-helper.md): 8. Truncation Helper, 9. Where to Use in CryptoDuels, 10. Contract Addresses, 11. Post-L2 Status (May 12 2026), 12. Identity Anti-Pattern — RNS is Cosmetic Only, 13. Reverse Resolution & Avatar Records, 14. Ronin Waypoint → Ronin Stash migration (deprecation), 15. Gotchas & Anti-Patterns, 16. Multi-Injected Provider Discovery, 17. Sky Mavis Frontend Guidelines (Official), 18. Reference Map.
