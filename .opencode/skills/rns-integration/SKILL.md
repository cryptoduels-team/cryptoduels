---
name: rns-integration
description: >-
  Ronin Name Service (RNS) integration — display .ron names instead of
  truncated addresses in lobby and duel screens. useRnsName/useRnsAddress
  hooks from tanto-widget, graceful fallback on resolution failure,
  RNS contract addresses, batch resolution via useReadContracts,
  caching strategy (staleTime largo), input field resolution with debounce,
  duel screen pattern (alice.ron vs 0xdef...123), identity anti-pattern,
  .ron.id ENS cross-chain bridge, OP Stack post-L2 status.
  Triggers on RNS, .ron, name resolution, useRnsName, useRnsAddress,
  display name, address display, Ronin Name Service, batch resolution,
  PlayerName, player address.
trigger: "cuando se muestra un address de jugador en la UI"
scope: web3
auto_invoke:
  - "Displaying player addresses in lobby or duel screens"
  - "Resolving .ron names from addresses"
  - "Formatting wallet addresses for display"
  - "Input fields accepting Ronin addresses or .ron names"
  - "Batch resolving names for player lists or leaderboards"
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
  updated: "2026-07-28"
---

# RNS Integration Skill

> Verified: 2026-07-28 — Contract addresses confirmed unchanged post-L2 hardfork (May 12 2026). tanto-widget latest NPM: 0.0.5 (GitHub tag 0.0.6 existe pero no publicado a NPM), wagmi 2.x (latest v2: 2.19.5), viem 2.55.x (latest: 2.55.10), TanStack Query 5.101.4+ (partialMatchKey array perf fix, PR #11084). Added: batch resolution, caching strategy, duel screen pattern, identity anti-pattern.

## 1. What is RNS

Ronin's ENS equivalent. `.ron` domains (e.g. `jihoz.ron`) resolve to Ronin addresses and vice versa — enabling human-readable names everywhere a hex address would otherwise appear.

RNS Unified is an ERC-721 contract — each `.ron` domain is an NFT with its own tokenId derived from `namehash(label)`. Resolution is a two-step process: ask the registry which resolver handles the name, then ask that resolver for the address.

### ENS cross-chain bridge (.ron.id)

Every `.ron` domain owner automatically gets an equivalent `.ron.id` domain compatible with ENS-aware apps (e.g. MetaMask). Example: `jihoz.ron` also works as `jihoz.ron.id` in ENS-compatible contexts. No extra registration needed. Relevant for CryptoDuels only if we surface user profiles outside the Ronin ecosystem.

### Domain rules

- Lowercase `a-z`, digits `0-9`, hyphens allowed (not leading/trailing/double)
- Minimum 3 characters
- Tiers: 3-char (Tier 1, >$200), 4-char (Tier 2, $50-$200), 5+ char (Tier 3, <$50)
- Annual renewal with 90-day grace period after expiry

## 2. Hooks from tanto-widget

Both hooks are exported from `@sky-mavis/tanto-widget` v0.0.5 (latest on NPM). No additional package required. Powered by Wagmi v2 + TanStack Query internally.

> tanto-widget 0.0.5 (Dec 2 2025) — typo fix for `getDefaultConfig` and Waypoint config no longer required init. NPM latest: 0.0.5. GitHub monorepo also has a `tanto-widget/0.0.6` tag (Feb 6 2026, Saigon chainId fix PR #72) but this version has NOT been published to NPM yet. Source: https://github.com/skymavis/tanto-kit/releases

```typescript
import { useRnsName, useRnsAddress } from '@sky-mavis/tanto-widget';

// Reverse resolution: address -> .ron name (the common case)
const { data: rnsName } = useRnsName({ address: '0x1234...abcd' });
// rnsName: "alice.ron" | null | undefined

// Forward resolution: .ron name -> address (rare, only for input fields)
const { data: resolvedAddress } = useRnsAddress({ name: 'alice.ron' });
// resolvedAddress: "0x1234...abcd" | null | undefined
```

> Both hooks use the named-parameter object pattern. Return value wraps in a `data` property consistent with Wagmi v2/TanStack Query conventions. Results are cached automatically via TanStack Query.

**Provider requirements:** App must be wrapped with `WagmiProvider` + `QueryClientProvider` + `TantoProvider`.

### TantoConnectButton exposes rns directly

```typescript
import { TantoConnectButton } from '@sky-mavis/tanto-widget';

<TantoConnectButton>
  {({ isConnected, showModal, address, rns }) =>
    isConnected ? <span>{rns ?? truncateAddress(address)}</span>
                : <button onClick={showModal}>Conectar</button>
  }
</TantoConnectButton>
```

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

> TanStack Query 5.101.4 (Jul 2026) — `partialMatchKey` array perf fix (PR #11084): array keys are now compared by indexed element iteration instead of recursive arrow function allocation. Impact: batch resolution queries with array-type query keys see reduced computation. Source: https://github.com/TanStack/query/pull/11084

## 4. Display Pattern — PlayerName Component

Reusable component: show `.ron` name if resolved, fall back to truncated address. Never block render on resolution.

```typescript
// apps/web/src/wallet/components/PlayerName.tsx
'use client';

import { useRnsName } from '@sky-mavis/tanto-widget';
import { truncateAddress } from '@/wallet/utils/truncateAddress';

interface PlayerNameProps {
  address: `0x${string}`;
  className?: string;
  /** Show full address as tooltip (default: true per Sky Mavis guidelines) */
  showTooltip?: boolean;
}

export function PlayerName({ address, className, showTooltip = true }: PlayerNameProps) {
  const { data: rnsName } = useRnsName({ address });

  return (
    <span
      className={className}
      title={showTooltip ? address : undefined}
      aria-label={rnsName ? `${rnsName} (${address})` : address}
    >
      {rnsName ?? truncateAddress(address)}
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
// apps/web/src/wallet/hooks/useRnsNames.ts
'use client';

import { useReadContracts } from 'wagmi';
import { namehash } from 'viem';

// Public Resolver ABI (minimal — only the name() reverse lookup)
const PUBLIC_RESOLVER_ABI = [
  {
    name: 'name',
    type: 'function',
    stateMutability: 'view',
    inputs: [{ name: 'node', type: 'bytes32' }],
    outputs: [{ name: '', type: 'string' }],
  },
] as const;

const PUBLIC_RESOLVER_MAINNET = '0xadb077d236d9e81fb24b96ae9cb8089ab9942d48';

/**
 * Batch-resolve RNS names for a list of addresses.
 * Returns a map: address (lowercase) -> .ron name | null
 *
 * Internally calls the Public Resolver for each address's reverse node
 * in a single multicall, then filters out empty strings.
 */
export function useRnsNames(addresses: `0x${string}`[]) {
  const contracts = addresses.map((address) => ({
    address: PUBLIC_RESOLVER_MAINNET as `0x${string}`,
    abi: PUBLIC_RESOLVER_ABI,
    functionName: 'name' as const,
    // Reverse node = namehash("{address_without_0x}.addr.reverse")
    args: [namehash(`${address.toLowerCase().slice(2)}.addr.reverse`)] as const,
  }));

  const { data, isLoading } = useReadContracts({
    contracts,
    query: {
      enabled: addresses.length > 0,
      staleTime: 1000 * 60 * 60 * 24, // 24h — names rarely change
    },
  });

  const names: Record<string, string | null> = {};
  addresses.forEach((address, i) => {
    const result = data?.[i];
    names[address.toLowerCase()] =
      result?.status === 'success' && result.result ? result.result : null;
  });

  return { names, isLoading };
}
```

Usage in lobby list:

```typescript
// apps/web/src/lobby/components/PlayerList.tsx
'use client';

import { useRnsNames } from '@/wallet/hooks/useRnsNames';
import { truncateAddress } from '@/wallet/utils/truncateAddress';

interface PlayerListProps {
  players: { address: `0x${string}`; joinedAt: number }[];
}

export function PlayerList({ players }: PlayerListProps) {
  const addresses = players.map((p) => p.address);
  const { names, isLoading } = useRnsNames(addresses);

  return (
    <ul>
      {players.map((player) => {
        const name = names[player.address.toLowerCase()];
        return (
          <li key={player.address} title={player.address}>
            <span className="font-mono text-sm">
              {name ?? truncateAddress(player.address)}
            </span>
          </li>
        );
      })}
    </ul>
  );
}
```

> **Wagmi multicall gotcha (Nov 2025, issue #4856):** There is a known bug where `useReadContracts` may only include one call in the multicall aggregate even when batching is enabled. If you observe N individual RPC calls instead of one multicall, pin wagmi to a version that has the fix, or verify by checking network requests in DevTools. The `tanto-widget` peer dep requires `wagmi: 2.x` — latest v2 is 2.19.5.

## 7. Input Resolution Pattern — RnsAddressInput

For input fields where users can type a `.ron` name or a hex address. Wait until user types `.ron` TLD or 0.2-1.0s after typing stops before resolving.

```typescript
// apps/web/src/wallet/components/RnsAddressInput.tsx
'use client';

import { useState, useDeferredValue } from 'react';
import { useRnsAddress } from '@sky-mavis/tanto-widget';
import { isAddress } from 'viem';

interface RnsAddressInputProps {
  onResolve: (address: `0x${string}` | null) => void;
  placeholder?: string;
  className?: string;
}

export function RnsAddressInput({ onResolve, placeholder, className }: RnsAddressInputProps) {
  const [input, setInput] = useState('');
  const deferredInput = useDeferredValue(input);

  const isRnsName = deferredInput.endsWith('.ron');
  const { data: resolvedAddress } = useRnsAddress(
    isRnsName ? { name: deferredInput } : { name: '' }
  );

  function handleChange(value: string) {
    setInput(value);
    if (isAddress(value)) {
      onResolve(value as `0x${string}`);
    } else if (value.endsWith('.ron') && resolvedAddress) {
      onResolve(resolvedAddress as `0x${string}`);
    } else {
      onResolve(null);
    }
  }

  return (
    <div className={className}>
      <input
        type="text"
        value={input}
        onChange={(e) => handleChange(e.target.value)}
        placeholder={placeholder ?? 'Dirección 0x... o nombre.ron'}
        className="w-full"
      />
      {isRnsName && resolvedAddress && (
        <p className="text-xs text-muted-foreground mt-1">
          Resuelto: {resolvedAddress.slice(0, 6)}...{resolvedAddress.slice(-4)}
        </p>
      )}
      {isRnsName && !resolvedAddress && deferredInput.length > 4 && (
        <p className="text-xs text-destructive mt-1">
          No se encontró este nombre .ron
        </p>
      )}
    </div>
  );
}
```

## 8. Truncation Helper

```typescript
// apps/web/src/wallet/utils/truncateAddress.ts
export function truncateAddress(address: string): string {
  if (!address || address.length < 12) return address;
  return `${address.slice(0, 6)}...${address.slice(-4)}`;
}
// "0xbd4b...0ab5"
```

## 9. Where to Use in CryptoDuels

| Screen | Location | Hook / Component |
|--------|-----------|-----------------|
| Lobby player list | Each queued player — batch resolve | `useRnsNames([...addresses])` |
| Duel screen header | player1 vs player2 | `<DuelHeader player1={...} player2={...} />` |
| Duel card | Individual player display | `<PlayerName address={...} />` |
| Result screen | Winner announcement | `<PlayerName address={winner} />` |
| Leaderboard | Each row — batch resolve | `useRnsNames([...addresses])` |
| Wallet profile / header | Connected account display | `rns` from `TantoConnectButton` |
| Send/transfer input | Address or .ron name entry | `<RnsAddressInput onResolve={...} />` |

**Rule of thumb:** Single address on screen → `useRnsName` (via `<PlayerName>`). Multiple addresses in a list → `useRnsNames` batch hook.

## 10. Contract Addresses

Verified post-L2 hardfork (May 12 2026). **No changes — same addresses as pre-L2.** RNS contract state was preserved via state snapshot during migration. Source: https://docs.skymavis.com/ronin/rns/reference/deployments

| Contract | Mainnet | Saigon Testnet |
|----------|---------|---------------|
| RNS Unified (Registry + Registrar) | `0x67c409dab0ee741a1b1be874bd1333234cfdbf44` | `0xf0c99c9677eda0d13291c093b27e6512e4acdf83` |
| Public Resolver | `0xadb077d236d9e81fb24b96ae9cb8089ab9942d48` | `0x803c459dcb8771e5354d1fc567ecc6885a9fd5e6` |
| RNS Reverse Registrar | `0xb8618a73cc08d2c4097d5c0e0f32fa4af4547e2f` | `0x0cc07f120dffdf507a6e983c54bcb402fc6bf716` |
| RON Registrar Controller | `0x662852853614cbbb5d04bf2e29955b97e3c50b69` | `0x512699b52ac2dc2b2ad505d9f29dcdad078fa799` |
| RNS Auction | `0xd55e6d80aea1ff4650bc952c1653ab3cf1b940a9` | `0xb962edded164f55d136e491a3022246815e1b5a8` |
| Name Checker | `0x486334ab27ffdc989fd6cbaf44e711ffa80a7bc2` | `0xbc07dfda8f91aae03141b98278cb2321e36ec2f3` |
| RNS Domain Price | `0x2bdc555a87db9207e5d175f0c12b237736181675` | `0x51caf51678f469e9dd4c878a7b0cebebbd4a4ab5` |

For CryptoDuels MVP we only read from **RNS Unified** + **Public Resolver** (via tanto-widget hooks and the batch `useRnsNames` hook). The other contracts are listed for completeness — useful if you ever need to register, auction, or query domain prices/availability programmatically.

### rnsjs library (non-React fallback)

`@roninnetwork/rnsjs` v0.2.3 is ethers-based and has NOT been updated since 2024. Use only outside React context (e.g. backend scripts, CLI tools). In React, ALWAYS prefer tanto-widget hooks.

```bash
pnpm add ethers @ethersproject/providers@5.7.2 @roninnetwork/rnsjs
```

```typescript
import { RNS } from '@roninnetwork/rnsjs';
import { JsonRpcProvider } from '@ethersproject/providers';

const provider = new JsonRpcProvider(providerUrl);
const rns = new RNS();
await rns.setProvider(provider, 2020); // 2020 mainnet / 202601 Saigon
const address = await rns.getAddr('jihoz.ron');          // forward
const { name } = await rns.getName('0xbd4b...0ab5');    // reverse
```

> Note: rnsjs import is `RNS` (not `RNSInstance`). The class name was corrected from earlier docs.

## 11. Post-L2 Status (May 12 2026)

Ronin migrated to Ethereum L2 (OP Stack) at block #55,577,490 on May 12 2026. RNS-specific status:

- **Contract addresses confirmed unchanged** — verified against official docs post-fork. RNS state was preserved via state snapshot.
- **tanto-widget hooks abstract the migration** — if Sky Mavis updates the SDK to point at new RPC endpoints, hooks continue to work transparently. Pin `@sky-mavis/tanto-widget` to a known-good version.
- **Faster block times (100-200ms post-fork)** mean resolution latency may improve slightly. TanStack Query's 24h `staleTime` remains appropriate.
- **Action required:** Verify via `id.roninchain.com` or by calling `name()` on the Reverse Registrar if you suspect a future contract upgrade. The docs page carries no explicit revision date.

## 12. Identity Anti-Pattern — RNS is Cosmetic Only

**Critical rule: never use a `.ron` name as a source of trust or authentication.**

RNS names are NFTs — they can be transferred or sold. A player named `topplayer.ron` today might be someone else tomorrow. This matters for CryptoDuels:

| Safe use | Unsafe use |
|----------|-----------|
| Display `alice.ron` in the duel UI | Use `alice.ron` to look up stored player stats |
| Show name in lobby player list | Grant permissions or bonuses based on `.ron` name |
| Copy `.ron` name to clipboard for sharing | Identify a player by their `.ron` name in the database |
| Resolve forward: name → address for input convenience | Trust that a resolved address "belongs to" a name permanently |

**Rule:** The Ronin address (`0x...`) is the stable identity. `.ron` names are display labels. Store and reference players by address. Resolve the name at display time only.

## 13. Reverse Resolution & Avatar Records

### Reverse resolution

`useRnsName({ address })` IS reverse resolution — it queries the `addr.reverse` namespace via the RNS Reverse Registrar, then asks the resolver for the `name()` text. Users who haven't set a primary name return `null`. Sky Mavis recommends users set a primary name on `id.roninchain.com`.

### Avatar / text records — gap in tanto-widget

RNS follows ENSIP-12 (avatar text records on the Public Resolver). The resolver supports `text(node, key)` for arbitrary keys including `avatar`. **However, tanto-widget v0.0.5 exposes only `useRnsName` and `useRnsAddress` — no `useRnsAvatar` hook.**

Implications for CryptoDuels:
- **MVP scope:** do NOT implement avatars. `PlayerName` stays text-only.
- **If ever needed post-MVP:** use `useReadContract` (Wagmi v2) against the Public Resolver, calling `text(namehash(name), 'avatar')`. Verify ENSIP-12 NFT ownership before rendering. Prefer waiting for a tanto-kit `useRnsAvatar` hook instead of rolling your own namehash + IPFS gateway.
- **Track upstream:** watch `tanto-kit` releases for a future `useRnsAvatar`.

## 14. Gotchas & Anti-Patterns

| Issue | Detail |
|-------|--------|
| Not all addresses have .ron names | Most wallets won't. Always implement truncated address fallback. |
| Resolution is async | Never block render. Show truncated address immediately, update when resolved. |
| Saigon testnet RNS sparse | Few test accounts have .ron names — don't rely on it for testing flows. |
| TanStack Query caches per-hook | `useRnsName` is cached. Don't re-call it in loops — render a `<PlayerName>` per list item or use the batch hook. |
| Expired names return null | Names past the 90-day grace period return null. Never use `staleTime: Infinity`. |
| rnsjs is stale (v0.2.3, 2024) | Ethers-based, no updates in 2 years. In React, always use tanto-widget hooks. |
| Provider setup required | Hooks need `WagmiProvider` + `QueryClientProvider` + `TantoProvider`. |
| Wagmi multicall bug (#4856, Nov 2025) | `useReadContracts` may serialize calls instead of batching. Check DevTools network tab if RPC load seems high. |
| tanto-widget v0.0.5 pre-1.0 | Major bumps can be breaking. Lock to exact version in package.json, review changelog on update. Note: GitHub tag 0.0.6 exists but NPM package is 0.0.5 — verify before updating. |
| Reverse node casing is exact | Batch hook: `namehash("{address_no_0x_lowercase}.addr.reverse")` — uppercase causes silent null. |
| Blocking render on RNS | UX freezes. Show address first, swap to name when ready. |
| Un-checksummed addresses | May fail silently. Use `getAddress()` from viem to normalize before passing to hooks. |
| .ron name as stable identity | Names are transferable NFTs — NOT a stable identity. Store players by address; resolve at display time only. |
| Mixing per-item + batch hooks in same list | Causes duplicate RPC calls and cache fragmentation. Pick one pattern per list. |
| `staleTime: Infinity` | Names expire. Use 24h max. |
| `npm install` instead of `pnpm add` | Project uses pnpm exclusively. |

## 16. Sky Mavis Frontend Guidelines (Official)

Per the official RNS frontend design guidelines:

1. **Replace addresses with RNS names** — wherever a Ronin address appears, show the .ron name if available.
2. **Input field resolution** — allow users to enter `.ron` names in any address input. Wait until the user types the `.ron` TLD or 0.2-1.0s after typing stops before resolving.
3. **Always show full address** — via tooltip, expandable section, or copy button. The .ron name supplements but never fully replaces the address.
4. **Graceful degradation** — if resolution fails or no name exists, display the truncated address without error states.

## 17. Reference Map

| Resource | Link |
|----------|------|
| Tanto Widget docs | https://docs.skymavis.com/ronin/wallet/tutorials/tanto-widget |
| tanto-kit GitHub | https://github.com/skymavis/tanto-kit/tree/main/packages/widget |
| RNS overview | https://docs.skymavis.com/ronin/rns |
| RNS integration guide | https://docs.skymavis.com/ronin/rns/guides/integrate-rns |
| RNS deployments (contract addresses) | https://docs.skymavis.com/ronin/rns/reference/deployments |
| RNS frontend design guidelines | https://docs.skymavis.com/ronin/rns/reference/frontend-guidelines |
| RNS domain management | https://id.roninchain.com/ |
| RNS contracts source (Solidity) | https://github.com/axieinfinity/rns-contracts |
| ENSIP-12 (avatar text records spec) | https://docs.ens.domains/ensip/12/ |
| Wagmi useReadContracts | https://wagmi.sh/react/api/hooks/useReadContracts |
| Wagmi multicall bug #4856 | https://github.com/wevm/wagmi/issues/4856 |
| rnsjs npm (v0.2.3, stale) | https://www.npmjs.com/package/@roninnetwork/rnsjs |
| Ronin L2 hardfork blog | https://blog.roninchain.com/p/powering-ronins-homecoming-to-ethereum |
| Related skill | `.opencode/skills/frontend-web3/SKILL.md` |
| Related skill | `.opencode/skills/ronin-waypoint-integration/SKILL.md` |
| Related skill | `.opencode/skills/tanstack-query/SKILL.md` (cache coordination) |
| Related skill | `.opencode/skills/deploy-ronin/SKILL.md` (L2 migration timeline) |
