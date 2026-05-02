---
name: rns-integration
description: >-
  Ronin Name Service (RNS) integration — display .ron names instead of
  truncated addresses in lobby and duel screens. useRnsName/useRnsAddress
  hooks from tanto-widget, graceful fallback on resolution failure,
  RNS contract addresses, input field resolution with debounce,
  .ron.id ENS cross-chain bridge, OP Stack migration considerations.
  Triggers on RNS, .ron, name resolution, useRnsName, useRnsAddress,
  display name, address display, Ronin Name Service.
trigger: "cuando se muestra un address de jugador en la UI"
scope: frontend
auto_invoke:
  - "Displaying player addresses in lobby or duel screens"
  - "Resolving .ron names from addresses"
  - "Formatting wallet addresses for display"
  - "Input fields accepting Ronin addresses or .ron names"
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
  updated: "2026-05-01"
---

# RNS Integration Skill

> Verified: 2026-05-01 (tanto-widget hooks unchanged, RNS contracts unchanged pre-L2 hardfork on May 12)

## 1. What is RNS

Ronin's ENS equivalent. `.ron` domains (e.g. `jihoz.ron`) resolve to Ronin addresses and vice versa — enabling human-readable names everywhere a hex address would otherwise appear.

RNS Unified is an ERC-721 contract — each `.ron` domain is an NFT with its own tokenId derived from `namehash(label)`. Resolution is a two-step process: ask the registry which resolver handles the name, then ask that resolver for the address.

### ENS cross-chain bridge (.ron.id)

Every `.ron` domain owner automatically gets an equivalent `.ron.id` domain compatible with ENS-aware apps (e.g. MetaMask). Example: `jihoz.ron` also works as `jihoz.ron.id` in ENS-compatible contexts. No extra registration needed. This is relevant for CryptoDuels if we ever surface user profiles outside the Ronin ecosystem.

### Domain rules

- Lowercase `a-z`, digits `0-9`, hyphens allowed (not leading/trailing/double)
- Minimum 3 characters
- Tiers: 3-char (Tier 1, >$200), 4-char (Tier 2, $50-$200), 5+ char (Tier 3, <$50)
- Annual renewal with 90-day grace period after expiry

## 2. Hooks from tanto-widget

Both hooks are exported directly from `@sky-mavis/tanto-widget` (part of the `skymavis/tanto-kit` monorepo). No additional package required. Powered by Wagmi v2 + TanStack Query internally.

```typescript
import { useRnsName, useRnsAddress } from '@sky-mavis/tanto-widget';

// Reverse resolution: address -> .ron name
const { data: rnsName } = useRnsName({ address: '0x1234...abcd' });
// rnsName: "jihoz.ron" | null | undefined

// Forward resolution: .ron name -> address
const { data: resolvedAddress } = useRnsAddress({ name: 'jihoz.ron' });
// resolvedAddress: "0x1234...abcd" | null | undefined
```

> Both hooks use the named-parameter object pattern. Return value wraps in a `data` property consistent with Wagmi v2/TanStack Query conventions. Results are cached automatically — no manual cache management needed.

**Provider requirements:** App must be wrapped with `WagmiProvider` + `QueryClientProvider` + `TantoProvider` for these hooks to work.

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

## 3. Display Pattern — PlayerName Component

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

## 4. Input Resolution Pattern — RnsAddressInput

For input fields where users can type a `.ron` name or a hex address. Follows Sky Mavis frontend guidelines: wait until user types `.ron` TLD or 0.2-1.0s after typing stops before resolving.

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

  // Only resolve when input looks like a .ron name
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
        placeholder={placeholder ?? 'Direccion 0x... o nombre.ron'}
        className="w-full"
      />
      {isRnsName && resolvedAddress && (
        <p className="text-xs text-muted-foreground mt-1">
          Resuelto: {resolvedAddress.slice(0, 6)}...{resolvedAddress.slice(-4)}
        </p>
      )}
      {isRnsName && !resolvedAddress && deferredInput.length > 4 && (
        <p className="text-xs text-destructive mt-1">
          No se encontro este nombre .ron
        </p>
      )}
    </div>
  );
}
```

## 5. Truncation Helper

```typescript
// apps/web/src/wallet/utils/truncateAddress.ts
export function truncateAddress(address: string): string {
  if (!address || address.length < 12) return address;
  return `${address.slice(0, 6)}...${address.slice(-4)}`;
}
// "0xbd4b...0ab5"
```

## 6. Where to Use in CryptoDuels

| Screen | Location | Hook / Component |
|--------|-----------|-----------------|
| Lobby player list | Next to each queued player | `<PlayerName address={...} />` |
| Duel card | player1 / player2 display | `<PlayerName address={...} />` |
| Result screen | Winner announcement | `<PlayerName address={winner} />` |
| Leaderboard | Each row | `<PlayerName address={...} />` |
| Wallet profile / header | Connected account display | `rns` from `TantoConnectButton` |
| Send/transfer input | Address or .ron name entry | `<RnsAddressInput onResolve={...} />` |
| Chat / social mentions | Display other players | `<PlayerName address={...} />` |

## 7. Contract Addresses

Verified against official docs 2026-05-01. Source: https://docs.skymavis.com/ronin/rns/reference/deployments

| Contract | Mainnet | Saigon Testnet |
|----------|---------|---------------|
| RNS Unified (Registry + Registrar) | `0x67c409dab0ee741a1b1be874bd1333234cfdbf44` | `0xf0c99c9677eda0d13291c093b27e6512e4acdf83` |
| Public Resolver | `0xadb077d236d9e81fb24b96ae9cb8089ab9942d48` | `0x803c459dcb8771e5354d1fc567ecc6885a9fd5e6` |
| RNS Reverse Registrar | `0xb8618a73cc08d2c4097d5c0e0f32fa4af4547e2f` | `0x0cc07f120dffdf507a6e983c54bcb402fc6bf716` |
| RON Registrar Controller | `0x662852853614cbbb5d04bf2e29955b97e3c50b69` | `0x512699b52ac2dc2b2ad505d9f29dcdad078fa799` |
| RNS Auction | `0xd55e6d80aea1ff4650bc952c1653ab3cf1b940a9` | `0xb962edded164f55d136e491a3022246815e1b5a8` |
| Name Checker | `0x486334ab27ffdc989fd6cbaf44e711ffa80a7bc2` | `0xbc07dfda8f91aae03141b98278cb2321e36ec2f3` |
| RNS Domain Price | `0x2bdc555a87db9207e5d175f0c12b237736181675` | `0x51caf51678f469e9dd4c878a7b0cebebbd4a4ab5` |

For CryptoDuels MVP we only read from **RNS Unified** + **Public Resolver** (via the tanto-widget hooks). The other contracts are listed for completeness — useful if you ever need to register, auction, or query domain prices/availability programmatically.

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

## 8. OP Stack Migration — RNS Impact

Full L2 migration timeline (mainnet hard fork May 12 2026, block 55,577,490) lives in the `deploy-ronin` skill. RNS-specific considerations:

- **Contract addresses above remain authoritative** — no official RNS redeployment has been announced. Verify post-fork via `id.roninchain.com` or by calling `name()` on the Reverse Registrar.
- **tanto-widget hooks abstract chain ID changes** — if Sky Mavis updates the SDK to point at new endpoints, the hooks work transparently. Pin `@sky-mavis/tanto-widget` to a known-good version for the migration window.
- **Faster block times (100-200ms post-fork)** mean resolution latency may improve. TanStack Query's default cache TTL stays appropriate — no tuning needed (see `tanstack-query` skill for cache coordination details).

## 9. Reverse Resolution & Avatar Records

### Reverse resolution (already what useRnsName does)

`useRnsName({ address })` IS reverse resolution under the hood — it queries the special-purpose `addr.reverse` namespace via the **RNS Reverse Registrar**, then asks the resolver for the `name()` text. Users who haven't set a primary name return `null`. Sky Mavis recommends users set a primary name on `id.roninchain.com` to be discoverable in apps.

For CryptoDuels: no extra wiring needed — `useRnsName` is the right tool.

### Avatar / text records — gap in tanto-widget (current limitation)

RNS follows **ENSIP-12** (avatar text records on the resolver). The Public Resolver supports `text(node, key)` for arbitrary keys including `avatar`. **However, tanto-widget exposes only `useRnsName` and `useRnsAddress` — no `useRnsAvatar` or generic `useRnsTextRecord` hook as of the verification date.**

Implications for CryptoDuels:
- **MVP scope**: do NOT implement avatars. The `PlayerName` component stays text-only. Plenty of value without them.
- **If ever needed post-MVP**: drop down to `useReadContract` (Wagmi v2) against the Public Resolver address, calling `text(namehash(name), 'avatar')`. Verify ownership per ENSIP-12 (NFT owner must match the resolved address) before rendering. Consider building this only after Sky Mavis ships a hook — adding a maintained dep is preferable to a hand-rolled namehash + IPFS gateway implementation.
- **Track upstream**: watch `tanto-kit` releases for a future `useRnsAvatar`/`useRnsTextRecord`. Cheap to swap once available.

## 10. Gotchas

| Gotcha | Detail |
|--------|--------|
| Not all addresses have .ron names | Most wallets won't. Always implement truncated address fallback. |
| Resolution is async and may be slow | Never block render. Show truncated address immediately, update when resolved. |
| Saigon testnet RNS may be sparse | Few test accounts will have registered .ron names — don't rely on it for testing. |
| Don't resolve on every render | `useRnsName` is internally cached via TanStack Query. Don't re-call it in loops. |
| Name rules: lowercase, 3+ chars | `.ron` names are lowercase `a-z`, `0-9`, hyphens (no leading/trailing/double). |
| Expired names resolve to null | Names past the 90-day grace period return null. Don't cache resolved names indefinitely. |
| rnsjs is stale (v0.2.3, 2024) | Ethers-based, no updates in 2 years. For React, always use tanto-widget hooks instead. |
| Provider setup required | Hooks need `WagmiProvider` + `QueryClientProvider` + `TantoProvider` wrapping the app. |

## 11. Anti-Patterns

| Anti-pattern | Why it's wrong |
|--------------|---------------|
| Blocking render until RNS resolves | UX freezes. Show address immediately, swap to name when ready. |
| Passing un-checksummed addresses | May cause resolution to fail silently. Use `getAddress()` from viem to normalize. |
| Calling `useRnsName` inside a loop for a list | One hook call per component instance — render a `<PlayerName>` per list item instead. |
| Displaying only the .ron name with no address title/tooltip | Users need the full address for verification. Always include `title={address}` on the element. |
| Assuming resolution always succeeds | Network errors and unregistered names both return null. Treat null as "no name found". |
| Resolving input before user types `.ron` | Premature API calls. Wait for TLD or debounce 200ms-1s after typing stops. |
| Using `npm install` for rnsjs | Project uses pnpm. Always `pnpm add`. |
| Installing rnsjs for React components | Unnecessary dependency. tanto-widget already provides useRnsName/useRnsAddress. |
| Caching .ron names forever client-side | Names can expire or be transferred. Let TanStack Query handle TTL-based caching. |

## 12. Sky Mavis Frontend Guidelines (Official)

Per the official RNS frontend design guidelines:

1. **Replace addresses with RNS names** — wherever a Ronin address appears, show the .ron name if available.
2. **Input field resolution** — allow users to enter `.ron` names in any address input. Wait until the user types the `.ron` TLD or 0.2-1.0s after typing stops before resolving.
3. **Always show full address** — via tooltip, expandable section, or copy button. The .ron name supplements but never fully replaces the address.
4. **Graceful degradation** — if resolution fails or no name exists, display the truncated address without error states.

## 13. Reference Map

| Resource | Link |
|----------|------|
| Tanto Widget docs | https://docs.skymavis.com/ronin/wallet/tutorials/tanto-widget |
| RNS overview | https://docs.skymavis.com/ronin/rns |
| RNS integration guide | https://docs.skymavis.com/ronin/rns/guides/integrate-rns |
| RNS deployments (contract addresses) | https://docs.skymavis.com/ronin/rns/reference/deployments |
| RNS frontend design guidelines | https://docs.skymavis.com/ronin/rns/reference/frontend-guidelines |
| RNS domain management | https://id.roninchain.com/ |
| tanto-kit GitHub (monorepo) | https://github.com/skymavis/tanto-kit |
| RNS contracts source (Solidity) | https://github.com/axieinfinity/rns-contracts |
| ENSIP-12 (avatar text records spec) | https://docs.ens.domains/ensip/12/ |
| rnsjs npm (v0.2.3, stale) | https://www.npmjs.com/package/@roninnetwork/rnsjs |
| Ronin L2 hardfork May 12 2026 | https://blog.roninchain.com/p/powering-ronins-homecoming-to-ethereum |
| Related skill | `.claude/skills/frontend-web3/SKILL.md` |
| Related skill | `.claude/skills/ronin-waypoint-integration/SKILL.md` |
| Related skill | `.claude/skills/tanstack-query/SKILL.md` (cache coordination) |
| Related skill | `.claude/skills/deploy-ronin/SKILL.md` (L2 migration timeline) |
